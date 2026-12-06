import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LeafletMap from '../components/ui/LeafletMap';
import { Colors } from '../constants/colors';
import { Radius, Shadow, Spacing } from '../constants/spacing';
import { FontFamily, FontSize } from '../constants/typography';
import { ApiMarket, imgUrl, marketApi } from '../lib/api';
import { formatKm, haversineKm } from '../utils/distance';

function buildDetailMapHtml(m: ApiMarket): string {
  if (!m.lat || !m.lng) return '<html><body style="background:#f0f0f0"></body></html>';
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%;overflow:hidden}
#map{width:100%;height:100%}
.leaflet-control-attribution,.leaflet-control-zoom{display:none}
.mpin{width:26px;height:26px;background:#2E7D32;border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 3px 8px rgba(0,0,0,.4)}
.leaflet-tooltip{background:#2E7D32;color:#fff;border:none;border-radius:8px;font-size:12px;font-weight:700;padding:4px 10px;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.leaflet-tooltip::before{border-top-color:#2E7D32}
</style>
</head>
<body>
<div id="map"></div>
<script>
var map=L.map('map',{zoomControl:false,dragging:true,scrollWheelZoom:false,doubleClickZoom:false}).setView([${m.lat},${m.lng}],15);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,subdomains:'abc'}).addTo(map);
var pin=L.divIcon({className:'',html:'<div class="mpin"></div>',iconSize:[26,26],iconAnchor:[13,26],popupAnchor:[0,-30]});
L.marker([${m.lat},${m.lng}],{icon:pin}).addTo(map)
  .bindTooltip('${m.name}',{permanent:true,direction:'top',offset:[0,-10]});
</script>
</body>
</html>`;
}

function isOpen(m: ApiMarket) {
  if (!m.open_hour || !m.close_hour) return false;
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  return h >= m.open_hour && h < m.close_hour;
}

function HeroCarousel({ images, onImagePress }: { images: string[]; onImagePress: (i: number) => void }) {
  const { width: SW } = useWindowDimensions();
  const [index, setIndex] = useState(0);

  if (images.length === 0) {
    return (
      <View style={[styles.heroImg, { width: SW, alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={styles.heroEmoji}>🏪</Text>
      </View>
    );
  }

  return (
    <View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={e => setIndex(Math.round(e.nativeEvent.contentOffset.x / SW))}
      >
        {images.map((img, i) => (
          <Pressable key={i} onPress={() => onImagePress(i)}>
            <Image source={{ uri: imgUrl(img)! }} style={[styles.heroImg, { width: SW }]} contentFit="cover" />
          </Pressable>
        ))}
      </ScrollView>
      {images.length > 1 && (
        <View style={styles.heroDots}>
          {images.map((_, i) => (
            <View key={i} style={[styles.heroDot, i === index && styles.heroDotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

export default function MarketDetail() {
  const { id }            = useLocalSearchParams<{ id: string }>();
  const { width: SW, height: SH } = useWindowDimensions();

  const [market,        setMarket]        = useState<ApiMarket | null>(null);
  const [loadingMarket, setLoadingMarket] = useState(true);
  const [userLocation,  setUserLocation]  = useState<{ lat: number; lng: number } | null>(null);
  const [lightboxIdx,   setLightboxIdx]   = useState<number | null>(null);
  const flatListRef = useRef<FlatList<string>>(null);

  // Get real GPS location
  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    })();
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoadingMarket(true);
    marketApi.getById(id)
      .then(setMarket)
      .catch(() => {})
      .finally(() => setLoadingMarket(false));
  }, [id]);


  if (loadingMarket || !market) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  const open = isOpen(market);

  const distVal = userLocation && market.lat && market.lng
    ? formatKm(haversineKm(userLocation.lat, userLocation.lng, market.lat, market.lng))
    : market.distance_km ? `${market.distance_km} km` : '—';
  const distSub = userLocation ? 'from you' : 'from city centre';

  const infoItems: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; sub?: string }[] = [
    { icon: 'location-outline',      label: 'Distance', value: distVal, sub: distSub },
    { icon: 'time-outline',          label: 'Hours',    value: `${market.opens ?? '—'} – ${market.closes ?? '—'}` },
    { icon: 'calendar-outline',      label: 'Days',      value: market.days ?? '—' },
    { icon: 'calendar-clear-outline', label: 'Holiday',  value: market.holiday ?? 'None' },
  ];

  const aboutText = market.category_slug === 'rythu-bazar'
    ? `${market.name} is a local farmer's market where you can buy fresh vegetables, fruits and daily essentials directly from farmers at affordable prices.`
    : `${market.name} is a local market where you can buy fresh vegetables, fruits and daily essentials at affordable prices.`;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar style="dark" />

      {/* Branded header */}
      <View style={styles.topHeader}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={20} color={Colors.textPrimary} />
        </Pressable>
        <View style={styles.brandBlock}>
          <Ionicons name="leaf" size={30} color={Colors.primary} />
          <Text style={styles.brandName}>Yzag Fresh</Text>
          <Text style={styles.brandSub}>Markets</Text>
        </View>
      </View>

      {/* Fullscreen image lightbox */}
      <Modal
        visible={lightboxIdx !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxIdx(null)}
        statusBarTranslucent
      >
        <View style={lb.overlay}>
          <FlatList
            ref={flatListRef}
            data={market.images ?? []}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={lightboxIdx ?? 0}
            getItemLayout={(_, index) => ({ length: SW, offset: SW * index, index })}
            keyExtractor={(_, i) => String(i)}
            renderItem={({ item }) => (
              <View style={{ width: SW, height: SH, alignItems: 'center', justifyContent: 'center' }}>
                <Image
                  source={{ uri: imgUrl(item)! }}
                  style={{ width: SW, height: SH * 0.75 }}
                  contentFit="contain"
                />
              </View>
            )}
            onMomentumScrollEnd={e => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / SW);
              setLightboxIdx(idx);
            }}
          />

          {/* Left arrow */}
          {(lightboxIdx ?? 0) > 0 && (
            <Pressable
              style={[lb.arrow, lb.arrowLeft]}
              onPress={() => {
                const next = (lightboxIdx ?? 0) - 1;
                flatListRef.current?.scrollToIndex({ index: next, animated: true });
                setLightboxIdx(next);
              }}
            >
              <Ionicons name="chevron-back" size={26} color="#fff" />
            </Pressable>
          )}

          {/* Right arrow */}
          {(lightboxIdx ?? 0) < (market.images?.length ?? 0) - 1 && (
            <Pressable
              style={[lb.arrow, lb.arrowRight]}
              onPress={() => {
                const next = (lightboxIdx ?? 0) + 1;
                flatListRef.current?.scrollToIndex({ index: next, animated: true });
                setLightboxIdx(next);
              }}
            >
              <Ionicons name="chevron-forward" size={26} color="#fff" />
            </Pressable>
          )}

          {/* Close */}
          <Pressable style={lb.close} onPress={() => setLightboxIdx(null)}>
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>

          {/* Counter */}
          <Text style={lb.counter}>
            {(lightboxIdx ?? 0) + 1} / {market.images?.length ?? 0}
          </Text>
        </View>
      </Modal>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Hero carousel */}
        <View style={styles.heroWrap}>
          <HeroCarousel images={market.images ?? []} onImagePress={setLightboxIdx} />
          <Pressable
            style={styles.shareFab}
            onPress={() => Share.share({ message: `${market.name} — ${market.address}\n\nhttps://maps.google.com/?q=${market.lat},${market.lng}` })}
          >
            <Ionicons name="share-social" size={16} color={Colors.textPrimary} />
          </Pressable>
          <Pressable
            style={styles.playFab}
            onPress={() => (market.images?.length ?? 0) > 0 && setLightboxIdx(0)}
          >
            <Ionicons name="play" size={16} color="#fff" />
          </Pressable>
        </View>

        {/* Title + status */}
        <View style={styles.titleSection}>
          <View style={styles.titleRow}>
            <Text style={styles.marketName} numberOfLines={1}>{market.name}</Text>
            <View style={[styles.statusChip, open ? styles.openChip : styles.closedChip]}>
              <Text style={[styles.statusText, open ? styles.openText : styles.closedText]}>
                {open ? 'Open' : 'Closed'}
              </Text>
            </View>
          </View>
          <View style={styles.locRow}>
            <Ionicons name="location-sharp" size={13} color={Colors.primary} />
            <Text style={styles.locText}>{market.area}, Visakhapatnam</Text>
          </View>
        </View>

        {/* Info grid */}
        <View style={styles.infoGrid}>
          {infoItems.map(item => (
            <View key={item.label} style={styles.infoCell}>
              <View style={styles.infoIconWrap}>
                <Ionicons name={item.icon} size={16} color={Colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>{item.label}</Text>
                <Text style={styles.infoValue}>{item.value}</Text>
                {item.sub && <Text style={styles.infoSub}>{item.sub}</Text>}
              </View>
            </View>
          ))}
        </View>

        {/* About */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeadRow}>
            <View style={styles.sectionBar} />
            <Text style={styles.sectionHeading}>About</Text>
          </View>
          <Text style={styles.aboutText}>{aboutText}</Text>
        </View>

        {/* Map preview */}
        <View style={styles.sectionBlock}>
          <View style={styles.mapPreview}>
            <LeafletMap html={buildDetailMapHtml(market)} style={{ flex: 1 }} />
            <View style={styles.mapAttribution}>
              <Ionicons name="map" size={11} color={Colors.textSecondary} />
              <Text style={styles.mapAttributionText}>Google Maps</Text>
            </View>
          </View>
        </View>

        {/* CTA */}
        <Pressable
          style={styles.ctaBtn}
          onPress={() => Linking.openURL(`https://maps.google.com/?q=${market.lat},${market.lng}`)}
        >
          <Ionicons name="navigate" size={16} color={Colors.textInverse} />
          <Text style={styles.ctaText}>Open in Google Maps</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  topHeader:  { alignItems: 'center', paddingTop: Spacing.lg, paddingBottom: Spacing.lg, backgroundColor: Colors.surface, position: 'relative' },
  backBtn:    { position: 'absolute', left: Spacing.lg, top: '50%', marginTop: -18, width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center', ...Shadow.sm, zIndex: 2 },
  brandBlock: { alignItems: 'center', gap: 1 },
  brandName:  { fontFamily: FontFamily.bold, fontSize: FontSize.xl, color: Colors.textPrimary, marginTop: 4 },
  brandSub:   { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.primary, letterSpacing: 0.5 },

  heroWrap:   { height: 230, backgroundColor: Colors.primaryPale, position: 'relative' },
  heroImg:    { height: 230 },
  heroEmoji:  { fontSize: 80 },
  heroDots:   { position: 'absolute', bottom: Spacing.md, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  heroDot:    { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' },
  heroDotActive: { backgroundColor: '#fff', width: 18 },
  shareFab:   { position: 'absolute', top: Spacing.lg, right: Spacing.lg, width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', ...Shadow.sm },
  playFab:    { position: 'absolute', top: Spacing.lg + 46, right: Spacing.lg, width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.danger, alignItems: 'center', justifyContent: 'center', ...Shadow.sm },

  titleSection: { padding: Spacing.xxl, paddingBottom: Spacing.lg, gap: Spacing.xs },
  titleRow:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  marketName:   { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: FontSize.xxl, color: Colors.textPrimary, letterSpacing: -0.3 },
  locRow:       { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locText:      { fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textSecondary },
  statusChip:   { borderRadius: Radius.full, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  openChip:     { backgroundColor: Colors.successLight },
  closedChip:   { backgroundColor: Colors.dangerLight },
  statusText:   { fontFamily: FontFamily.bold, fontSize: FontSize.xs },
  openText:     { color: Colors.success },
  closedText:   { color: Colors.danger },

  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, marginBottom: Spacing.lg },
  infoCell: { width: '47.5%', flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.sm, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  infoIconWrap: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { fontFamily: FontFamily.regular, fontSize: 11, color: Colors.textMuted },
  infoValue: { fontFamily: FontFamily.bold, fontSize: 13, color: Colors.textPrimary, marginTop: 1, flexShrink: 1 },
  infoSub:   { fontFamily: FontFamily.regular, fontSize: 10, color: Colors.textMuted, marginTop: 1 },

  sectionBlock:   { marginHorizontal: Spacing.xxl, marginBottom: Spacing.lg },
  sectionHeadRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  sectionBar:     { width: 3, height: 16, borderRadius: 2, backgroundColor: Colors.primary },
  sectionHeading: { fontFamily: FontFamily.bold, fontSize: FontSize.md, color: Colors.textPrimary },
  aboutText:      { fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },

  mapPreview: { height: 170, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  mapAttribution: { position: 'absolute', bottom: Spacing.sm, left: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  mapAttributionText: { fontFamily: FontFamily.medium, fontSize: 10, color: Colors.textSecondary },

  ctaBtn:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, marginHorizontal: Spacing.xxl, backgroundColor: Colors.primaryDark, borderRadius: Radius.lg, paddingVertical: Spacing.md + 2, ...Shadow.sm },
  ctaText: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: Colors.textInverse },
});

const lb = StyleSheet.create({
  overlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' },
  close:      { position: 'absolute', top: 52, right: Spacing.lg, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  counter:    { position: 'absolute', bottom: 44, alignSelf: 'center', fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: 'rgba(255,255,255,0.8)' },
  arrow:      { position: 'absolute', top: '42%', width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  arrowLeft:  { left: Spacing.lg },
  arrowRight: { right: Spacing.lg },
});
