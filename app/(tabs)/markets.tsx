import { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MarketListRow from '../../components/MarketListRow';
import { marketApi, ApiMarket, imgUrl } from '../../lib/api';
import { haversineKm, formatKm } from '../../utils/distance';
import { Colors } from '../../constants/colors';
import { FontFamily, FontSize } from '../../constants/typography';
import { Spacing, Radius, Shadow } from '../../constants/spacing';
import { FALLBACK_RYTHU, FALLBACK_LOCAL, DAY_KEYS, isOpenNow, sortByDistance, UserLocation } from '../../lib/marketsData';
import { useUserGps } from '../../hooks/useUserGps';

const DAY_FULL: Record<string, string> = {
  Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday',
  Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday',
};

function FeaturedCard({ m, userLocation }: { m: ApiMarket; userLocation: UserLocation }) {
  const open     = isOpenNow(m.open_hour, m.close_hour);
  const firstImg = m.images?.[0] ? imgUrl(m.images[0]) : null;
  const dist = userLocation && m.lat && m.lng
    ? formatKm(haversineKm(userLocation.lat, userLocation.lng, m.lat, m.lng))
    : m.distance_km ? `${m.distance_km} km` : null;
  return (
    <Pressable
      style={featCard.card}
      onPress={() => router.push({ pathname: '/market-detail', params: { id: m.id } } as any)}
    >
      <View style={[featCard.imgWrap, { backgroundColor: m.bg_color }]}>
        {firstImg
          ? <Image source={{ uri: firstImg }} style={StyleSheet.absoluteFill} contentFit="cover" />
          : <Text style={featCard.emoji}>🏪</Text>
        }
        <View style={[featCard.statusBadge, open ? featCard.openBadge : featCard.closedBadge]}>
          <Text style={featCard.statusBadgeText}>{open ? 'OPEN' : 'CLOSED'}</Text>
        </View>
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.75)']} style={featCard.nameOverlay}>
          <Text style={featCard.nameOverlayText} numberOfLines={2}>{m.name}</Text>
        </LinearGradient>
      </View>
      <View style={featCard.info}>
        <View style={featCard.metaRow}>
          <Ionicons name="star" size={12} color="#F59E0B" />
          <Text style={featCard.metaBold}>{m.rating}</Text>
          <Text style={featCard.metaDot}>·</Text>
          <Text style={featCard.meta}>{m.vendors_count} vendors</Text>
        </View>
        <View style={featCard.metaRow}>
          <Text style={featCard.meta}>{dist ?? '—'}</Text>
          <Text style={featCard.metaDot}>·</Text>
          <Text style={featCard.meta}>{m.opens} – {m.closes}</Text>
        </View>
      </View>
    </Pressable>
  );
}
const featCard = StyleSheet.create({
  card:      { width: 190, backgroundColor: Colors.surface, borderRadius: Radius.xl, overflow: 'hidden', ...Shadow.sm },
  imgWrap:   { height: 130, alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' },
  emoji:     { fontSize: 52 },
  statusBadge: { position: 'absolute', top: Spacing.sm, left: Spacing.sm, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 3 },
  openBadge:   { backgroundColor: Colors.primaryAccent },
  closedBadge: { backgroundColor: Colors.danger },
  statusBadgeText: { fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.3, color: Colors.textInverse },
  nameOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: Spacing.sm, paddingTop: Spacing.xl, paddingBottom: Spacing.sm },
  nameOverlayText: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: '#fff' },
  info:      { padding: Spacing.md, gap: 4 },
  metaRow:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaBold:  { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.textPrimary },
  metaDot:   { fontSize: FontSize.xs, color: Colors.textMuted },
  meta:      { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textMuted },
});

type Segment = 'rythu' | 'local';

export default function MarketsScreen() {
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<Segment>('rythu');
  const [rythuMarkets, setRythuMarkets] = useState<ApiMarket[]>(FALLBACK_RYTHU);
  const [localMarkets, setLocalMarkets] = useState<ApiMarket[]>(FALLBACK_LOCAL);
  const todayIdx = new Date().getDay();
  const [selDay, setSelDay] = useState(DAY_KEYS[todayIdx]);
  const userLocation = useUserGps();

  const fetchMarkets = useCallback(async () => {
    try {
      const all = await marketApi.getAll();
      const rythu = all.filter(m => m.category_slug === 'rythu-bazar');
      const local = all.filter(m => m.category_slug === 'local-market');
      if (rythu.length) setRythuMarkets(rythu);
      if (local.length) setLocalMarkets(local);
    } catch {
      // keep fallback data on network error
    }
  }, []);

  useEffect(() => { fetchMarkets(); }, [fetchMarkets]);

  const filteredRythu = sortByDistance(
    rythuMarkets.filter(m => query === '' || m.name.toLowerCase().includes(query.toLowerCase())),
    userLocation
  );

  const filteredLocal = sortByDistance(
    localMarkets.filter(m =>
      m.day_of_week === selDay &&
      (query === '' || m.name.toLowerCase().includes(query.toLowerCase()))
    ),
    userLocation
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.title}>Markets</Text>
            <View style={styles.locationRow}>
              <Ionicons name="location-sharp" size={13} color={Colors.primaryAccent} />
              <Text style={styles.locationText}>Visakhapatnam</Text>
              <Ionicons name="chevron-down" size={11} color={Colors.textMuted} />
            </View>
          </View>
          <Pressable style={styles.bellBtn} onPress={() => router.push('/notifications' as any)}>
            <Ionicons name="notifications-outline" size={20} color={Colors.textPrimary} />
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search markets or areas…"
              placeholderTextColor={Colors.textMuted}
              value={query}
              onChangeText={setQuery}
            />
          </View>
          <Pressable style={styles.filterBtn}>
            <Ionicons name="options-outline" size={18} color={Colors.textInverse} />
          </Pressable>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100, paddingTop: Spacing.lg }}>
        {/* Segment toggle */}
        <View style={styles.segmentWrap}>
          <Pressable style={[styles.segment, segment === 'rythu' && styles.segmentActive]} onPress={() => setSegment('rythu')}>
            <Ionicons name="storefront-outline" size={15} color={segment === 'rythu' ? Colors.textInverse : Colors.textSecondary} />
            <Text style={[styles.segmentText, segment === 'rythu' && styles.segmentTextActive]}>Rythu Bazars</Text>
          </Pressable>
          <Pressable style={[styles.segment, segment === 'local' && styles.segmentActive]} onPress={() => setSegment('local')}>
            <Ionicons name="basket-outline" size={15} color={segment === 'local' ? Colors.textInverse : Colors.textSecondary} />
            <Text style={[styles.segmentText, segment === 'local' && styles.segmentTextActive]}>Local Markets</Text>
          </Pressable>
        </View>

        {segment === 'rythu' ? (
          <>
            <View style={styles.sectionHead}>
              <View style={styles.sectionTitleRow}>
                <View style={styles.sectionBar} />
                <Text style={styles.sectionTitle}>Featured Rythu Bazars</Text>
              </View>
              <Pressable onPress={() => router.push('/rythu-bazars' as any)} hitSlop={8}>
                <Text style={styles.viewAll}>View all ›</Text>
              </Pressable>
            </View>
            <FlatList
              data={filteredRythu.slice(0, 6)}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={m => String(m.id)}
              contentContainerStyle={{ paddingHorizontal: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.sm }}
              renderItem={({ item }) => <FeaturedCard m={item} userLocation={userLocation} />}
            />

            <View style={[styles.sectionHead, { marginTop: Spacing.lg }]}>
              <View style={styles.sectionTitleRow}>
                <View style={styles.sectionBar} />
                <Text style={styles.sectionTitle}>All Rythu Bazars Near You</Text>
              </View>
            </View>
            <View style={styles.listGroup}>
              {filteredRythu.length > 0
                ? filteredRythu.map(m => <MarketListRow key={m.id} m={m} userLocation={userLocation} />)
                : <Text style={styles.empty}>No Rythu Bazars match your search</Text>
              }
            </View>
          </>
        ) : (
          <>
            <Text style={styles.selectDayLabel}>Select Day</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.daysRow}>
              {DAY_KEYS.map((d, i) => {
                const isToday = i === todayIdx;
                const active  = d === selDay;
                return (
                  <Pressable key={d} style={[styles.dayChip, active && styles.dayChipActive]} onPress={() => setSelDay(d)}>
                    {isToday && <Text style={[styles.dayChipSub, active && styles.dayLabelActive]}>Today</Text>}
                    <Text style={[styles.dayLabel, active && styles.dayLabelActive]}>{d}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={[styles.sectionHead, { marginTop: Spacing.lg }]}>
              <View style={styles.sectionTitleRow}>
                <View style={styles.sectionBar} />
                <Text style={styles.sectionTitle}>Markets on {DAY_FULL[selDay]} ({filteredLocal.length})</Text>
              </View>
            </View>
            <View style={styles.listGroup}>
              {filteredLocal.length > 0
                ? filteredLocal.map(m => <MarketListRow key={m.id} m={m} userLocation={userLocation} />)
                : <Text style={styles.empty}>No markets on {DAY_FULL[selDay]}</Text>
              }
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },

  header:       { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg, backgroundColor: Colors.surface, gap: Spacing.md },
  headerTop:    { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  title:        { fontFamily: FontFamily.bold, fontSize: FontSize.xxl, color: Colors.textPrimary, letterSpacing: -0.5 },
  locationRow:  { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  locationText: { fontFamily: FontFamily.medium, fontSize: FontSize.sm, color: Colors.textSecondary },
  bellBtn:      { width: 38, height: 38, borderRadius: Radius.full, backgroundColor: Colors.surfaceAlt, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },

  searchRow:   { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  searchBar:   { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surfaceAlt, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.lg, height: 46, gap: Spacing.sm },
  searchInput: { flex: 1, fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textPrimary, padding: 0 },
  filterBtn:   { width: 46, height: 46, borderRadius: Radius.lg, backgroundColor: Colors.primaryAccent, alignItems: 'center', justifyContent: 'center', ...Shadow.sm },

  segmentWrap:    { flexDirection: 'row', marginHorizontal: Spacing.lg, marginBottom: Spacing.xl, backgroundColor: Colors.surface, borderRadius: Radius.full, padding: 4, borderWidth: 1, borderColor: Colors.border, ...Shadow.sm },
  segment:        { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: Spacing.sm + 2, borderRadius: Radius.full },
  segmentActive:  { backgroundColor: Colors.primaryAccent },
  segmentText:    { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textSecondary },
  segmentTextActive: { color: Colors.textInverse },

  sectionHead:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: Spacing.lg, marginBottom: Spacing.md },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  sectionBar:      { width: 3, height: 16, borderRadius: 2, backgroundColor: Colors.primaryAccent },
  sectionTitle:    { fontFamily: FontFamily.bold, fontSize: FontSize.lg, color: Colors.textPrimary, letterSpacing: -0.3 },
  viewAll:         { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.primaryAccent },

  listGroup: { paddingHorizontal: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.lg },
  empty:     { fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textMuted, textAlign: 'center', paddingVertical: Spacing.xl },

  selectDayLabel: { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textPrimary, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  daysRow:        { gap: Spacing.sm, paddingHorizontal: Spacing.lg },
  dayChip:        { width: 52, height: 52, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  dayChipActive:  { backgroundColor: Colors.primaryAccent, borderColor: Colors.primaryAccent },
  dayChipSub:     { fontFamily: FontFamily.regular, fontSize: 9, color: Colors.textMuted },
  dayLabel:       { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.textPrimary },
  dayLabelActive: { color: Colors.textInverse },
});
