import { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, Pressable, Dimensions,
  ScrollView, TextInput, Modal, KeyboardAvoidingView, Platform, Share,
  NativeSyntheticEvent, NativeScrollEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons, MaterialIcons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import BANNER_IMG from '../../assets/icons/banner-home.png';
import { router } from 'expo-router';
import { Colors } from '../../constants/colors';
import { FontFamily, FontSize } from '../../constants/typography';
import { Spacing, Radius, Shadow } from '../../constants/spacing';
import { TINTS } from '../../constants/tints';
import { Image } from 'expo-image';
import { api, ApiProduct, imgUrl, BASE_URL, PROD_API_URL } from '../../lib/api';
import { useFavourites } from '../../hooks/useFavourites';
import { useAuthGuard } from '../../hooks/useAuthGuard';
import { useLocation } from '../../hooks/useLocation';

interface MarketRate { id: string; emoji: string; image_url: string | null; name: string; te: string; today: number; prev: number; chg: number; unit: string; category_name: string; }
interface ShopProduct { id: string; name: string; te: string; emoji: string; price: number; orig: number; unit: string; image_url: string | null; discount: number; }
interface ApiBanner { id: string; image_url: string; sort_order: number; }

const DEFAULT_BANNER_INTERVAL_MS = 10000;

function apiToRate(p: ApiProduct): MarketRate {
  return { id: p.id, emoji: p.emoji || '🥦', image_url: imgUrl(p.image_url), name: p.name, te: p.telugu_name || '', today: Math.round(p.price), prev: Math.round(p.previous_price), chg: +(p.price - p.previous_price).toFixed(0), unit: p.unit, category_name: p.category_name };
}
function apiToShop(p: ApiProduct): ShopProduct {
  const discount = p.previous_price > p.price ? Math.round(((p.previous_price - p.price) / p.previous_price) * 100) : 0;
  return { id: p.id, name: p.name, te: p.telugu_name || '', emoji: p.emoji || '🥦', price: Math.round(p.price), orig: Math.round(p.previous_price), unit: p.unit, image_url: imgUrl(p.image_url), discount };
}

const CHICKEN_TINTS = ['#FDEBEC', '#E6F6F3', '#EAF3FC', '#FDF3DC'];

type Lang = 'en' | 'te';

/* ── static UI copy (toggled by the EN/TE header button) ──── */
const UI = {
  en: {
    search:      (n: number) => `Search ${n || ''} items…`.replace('  ', ' '),
    ratesTitle:  "Today's Vizag Rythu Bazar Rates",
    viewAll:     'View All',
    favTitle:    'Your Favourite Items',
    favEmpty:    'Tap ♡ on any item to follow its price here',
    chickenTitle:'Vizag Chicken Rates',
    shopTitle:   'Shopping List',
    seeAll:      'See all',
    view:        'view',
    bestBuyTitle:'Best Buy Today',
    tableTitle:  "Today's Price Table",
    today:       'Today',
    yesterday:   'Yesterday',
    noItems:     'No items found',
    noItemsFor:  (query: string) => `We couldn't find anything for "${query}"`,
  },
  te: {
    search:      (n: number) => `${n || ''} వస్తువులను వెతకండి…`.replace('  ', ' '),
    ratesTitle:  'నేటి విశాఖ రైతు బజార్ ధరలు',
    viewAll:     'అన్నీ చూడండి',
    favTitle:    'మీ ఇష్టమైన వస్తువులు',
    favEmpty:    'ధరను ఇక్కడ చూడటానికి ఏదైనా వస్తువుపై ♡ నొక్కండి',
    chickenTitle:'విశాఖ చికెన్ ధరలు',
    shopTitle:   'షాపింగ్ జాబితా',
    seeAll:      'అన్నీ చూడండి',
    view:        'చూడండి',
    bestBuyTitle:'ఈరోజు ఉత్తమ కొనుగోళ్లు',
    tableTitle:  'నేటి ధరల పట్టిక',
    today:       'నేడు',
    yesterday:   'నిన్న',
    noItems:     'ఏమీ కనబడలేదు',
    noItemsFor:  (query: string) => `"${query}" కోసం ఏమీ కనబడలేదు`,
  },
} as const;

/* ── small building blocks ───────────────────────────────── */

function SectionHeader({ title, icon, action, onPress }: {
  title: string; icon?: React.ReactNode; action?: string; onPress?: () => void;
}) {
  return (
    <View style={sh.row}>
      <View style={sh.left}>
        {icon}
        <Text style={sh.title}>{title}</Text>
      </View>
      {action && onPress && (
        <Pressable onPress={onPress} hitSlop={8}>
          <Text style={sh.action}>{action} ›</Text>
        </Pressable>
      )}
    </View>
  );
}

const sh = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: Spacing.lg, marginBottom: Spacing.md },
  left: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontFamily: FontFamily.bold, fontSize: FontSize.lg, color: Colors.textPrimary, letterSpacing: -0.3 },
  action: { fontFamily: FontFamily.medium, fontSize: FontSize.sm, color: Colors.primaryAccent },
});

/** Produce thumbnail with a tinted backdrop, falling back to the emoji. */
function Produce({ url, emoji, size, tint, radius }: {
  url: string | null; emoji: string; size: number; tint: string; radius?: number;
}) {
  return (
    <View style={[pr.box, { width: size, height: size, backgroundColor: tint, borderRadius: radius ?? size / 2 }]}>
      {url
        ? <Image source={{ uri: url }} style={{ width: size, height: size }} contentFit="contain" />
        : <Text style={{ fontSize: size * 0.45 }}>{emoji}</Text>}
    </View>
  );
}

const pr = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});

/** ▲ ₹4 / ▼ ₹1 pill against yesterday's price. */
function Delta({ chg }: { chg: number }) {
  if (!chg) return null;
  const up = chg > 0;
  return (
    <View style={[dl.pill, { backgroundColor: up ? '#FDECEC' : '#E8F6EC' }]}>
      <Ionicons name={up ? 'arrow-up' : 'arrow-down'} size={9} color={up ? Colors.danger : Colors.primaryAccent} />
      <Text style={[dl.text, { color: up ? Colors.danger : Colors.primaryAccent }]}>₹{Math.abs(chg)}</Text>
    </View>
  );
}

const dl = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 1, borderRadius: Radius.full, paddingHorizontal: 5, paddingVertical: 2 },
  text: { fontFamily: FontFamily.numMed, fontSize: 10 },
});

function NoResults({ query, lang }: { query: string; lang: Lang }) {
  const ui = UI[lang];
  return (
    <View style={nr.wrap}>
      <View style={nr.iconWrap}>
        <Ionicons name="search-outline" size={26} color={Colors.textMuted} />
      </View>
      <Text style={nr.title}>{ui.noItems}</Text>
      <Text style={nr.sub} numberOfLines={1}>{ui.noItemsFor(query)}</Text>
    </View>
  );
}

const nr = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxl, paddingHorizontal: Spacing.lg },
  iconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#F2F3F5',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  title: { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textPrimary },
  sub:   { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2, maxWidth: 260, textAlign: 'center' },
});

/** Tries the local API first (where a banner uploaded via the local dashboard
 *  actually lives), falling back to production only if that 404s (the usual
 *  case when testing against prod-seeded data that was never synced down). */
function BannerImage({ path, style }: { path: string; style: object }) {
  const isAbsolute = path.startsWith('http');
  const [useFallback, setUseFallback] = useState(false);
  const uri = isAbsolute ? path : `${useFallback ? PROD_API_URL : BASE_URL}${path}`;
  return (
    <Image
      source={{ uri }}
      style={style}
      contentFit="cover"
      onError={() => { if (!isAbsolute && !useFallback) setUseFallback(true); }}
    />
  );
}

function BannerCarousel({ banners, intervalMs }: { banners: ApiBanner[]; intervalMs: number }) {
  // Each page is exactly the full screen width — that's what pagingEnabled
  // snaps to. Making the page narrower (e.g. to leave room for the card's
  // side margins) left paging misaligned with the actual snap width, so the
  // next banner peeked in at the edge. The side margins are applied *inside*
  // each page instead, via the image's own width below.
  const screenW = Dimensions.get('window').width;
  const imageW = screenW - Spacing.lg * 2;
  const scrollRef = useRef<ScrollView>(null);
  const indexRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);

  // Auto-advance (interval set by the admin in the dashboard), wrapping back
  // to the first banner at the end. Manual swipes reset the timer implicitly
  // since this effect only depends on banners.length/intervalMs — the interval
  // itself always reads the latest index via indexRef so it never fights a
  // swipe that's already in progress.
  // A plain ScrollView.scrollTo is used instead of FlatList's scrollToIndex —
  // the latter doesn't reliably move a paged horizontal list on the web
  // renderer, which is what Expo's web preview runs on.
  useEffect(() => {
    if (banners.length < 2) return;
    const id = setInterval(() => {
      const next = (indexRef.current + 1) % banners.length;
      scrollRef.current?.scrollTo({ x: next * screenW, animated: true });
      indexRef.current = next;
      setActiveIndex(next);
    }, intervalMs);
    return () => clearInterval(id);
  }, [banners.length, intervalMs, screenW]);

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / screenW);
    indexRef.current = index;
    setActiveIndex(index);
  };

  if (banners.length === 0) {
    return <Image source={BANNER_IMG} style={styles.banner} contentFit="cover" />;
  }

  return (
    <View>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumScrollEnd}
      >
        {banners.map(b => (
          <View key={b.id} style={{ width: screenW, alignItems: 'center' }}>
            <BannerImage path={b.image_url} style={[styles.banner, { width: imageW, marginHorizontal: 0 }]} />
          </View>
        ))}
      </ScrollView>
      {banners.length > 1 && (
        <View style={styles.bannerDots}>
          {banners.map((b, i) => (
            <View key={b.id} style={[styles.bannerDot, i === activeIndex && styles.bannerDotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

/* ── screen ──────────────────────────────────────────────── */

export default function HomeScreen() {
  const { ids, toggle } = useFavourites();
  const { guard } = useAuthGuard();
  const { locationText, loading: locLoading, isCustom, setCustomLocation, resetToGPS } = useLocation();
  const [locationModal, setLocationModal] = useState(false);
  const [locationInput, setLocationInput] = useState('');
  const [query, setQuery] = useState('');
  const [rates, setRates] = useState<MarketRate[]>([]);
  const [allProducts, setAllProducts] = useState<ShopProduct[]>([]);
  const [banners, setBanners] = useState<ApiBanner[]>([]);
  const [bannerIntervalMs, setBannerIntervalMs] = useState(DEFAULT_BANNER_INTERVAL_MS);

  // The header's 文A button. Product names come from the API in both
  // languages; static section headings/labels come from the UI dict above.
  const [lang, setLang] = useState<Lang>('en');
  const ui = UI[lang];
  const label = (it: { name: string; te: string }) => (lang === 'te' && it.te ? it.te : it.name);
  const subLabel = (it: { name: string; te: string }) => (lang === 'te' ? it.name : it.te);

  const now = new Date();
  const dateLine = `${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} | ${now.toLocaleDateString('en-IN', { weekday: 'long' })}`;

  const shareChickenRates = async () => {
    const lines = chickenRates.map(c => `${c.name}: ₹${c.today}/${c.unit}`).join('\n');
    try {
      await Share.share({ message: `🐔 Vizag Chicken Rates — ${dateLine}\n\n${lines}\n\nYZAG Fresh` });
    } catch { /* user cancelled or share sheet unavailable */ }
  };

  useEffect(() => {
    // Market rates come from the market_rates table (daily Rythu Bazar wholesale prices)
    api.get<ApiProduct[]>('/api/market-rates?limit=500')
      .then(data => setRates(data.map(apiToRate)))
      .catch(() => {});
    // Shop products come from the products table (orderable items)
    api.get<ApiProduct[]>('/api/products?limit=200')
      .then(data => setAllProducts(data.filter(p => p.is_active).map(apiToShop)))
      .catch(() => {});
    // Raw relative paths — resolved per-item in BannerCarousel with a
    // local-first, prod-fallback <Image onError>, since a banner uploaded
    // through the local dashboard only exists on the local API's disk.
    api.get<ApiBanner[]>('/api/banners')
      .then(data => setBanners(data))
      .catch(() => {});
    api.get<{ interval_seconds: number }>('/api/banners/settings')
      .then(data => setBannerIntervalMs(data.interval_seconds * 1000))
      .catch(() => {});
  }, []);

  const q = query.trim().toLowerCase();
  const match = (it: { name: string; te: string }) =>
    it.name.toLowerCase().includes(q) || it.te.toLowerCase().includes(q);

  const gridRates    = q ? rates.filter(match) : rates.slice(0, 6);
  const favRates     = rates.filter(r => ids.includes(r.id)).slice(0, 8);
  const shopProducts = q ? allProducts.filter(match) : allProducts.slice(0, 4);
  const bestBuys     = [...rates].sort((a, b) => a.chg - b.chg).slice(0, 8);
  const tableRates   = q ? rates.filter(match) : rates.slice(0, 8);
  const chickenRates = rates.filter(r => r.category_name.toLowerCase() === 'non veg');

  const toggleFav = (id: string) =>
    guard({ type: 'TOGGLE_FAVOURITE', payload: id, returnTo: '/(tabs)/home' }, () => toggle(id));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="dark" />

      {/* ── Header ── */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Image
            source={require('../../assets/images/home-logo.png')}
            style={styles.logo}
            contentFit="contain"
            contentPosition="left"
          />
          <View style={styles.headerActions}>
            <Pressable
              style={[styles.circleBtn, lang === 'te' && styles.circleBtnActive]}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setLang(l => (l === 'en' ? 'te' : 'en')); }}
              hitSlop={6}
            >
              <MaterialIcons name="translate" size={19} color={lang === 'te' ? Colors.textInverse : Colors.textPrimary} />
            </Pressable>
            <Pressable style={styles.circleBtn} onPress={() => router.push('/notifications' as any)} hitSlop={6}>
              <Ionicons name="notifications-outline" size={19} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        <Pressable
          style={styles.locRow}
          onPress={() => { setLocationInput(locationText); setLocationModal(true); }}
          hitSlop={6}
        >
          <Ionicons name="location-sharp" size={13} color={Colors.primaryAccent} />
          <Text style={styles.locText} numberOfLines={1}>
            {locLoading ? '…' : (locationText || 'Visakhapatnam')}
          </Text>
          <Ionicons name="chevron-down" size={11} color={Colors.textMuted} />
        </Pressable>

        <View style={styles.search}>
          <Ionicons name="search" size={17} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={ui.search(rates.length)}
            placeholderTextColor={Colors.textMuted}
            value={query}
            onChangeText={setQuery}
            underlineColorAndroid="transparent"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={Colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 110 }}>

        {/* ── Today's Rythu Bazar Rates ── */}
        <View style={styles.rateHead}>
          <View style={{ flex: 1 }}>
            <Text style={sh.title}>{ui.ratesTitle}</Text>
            <Text style={styles.dateLine}>{dateLine}</Text>
          </View>
          <Pressable onPress={() => router.push('/(tabs)/price' as any)} hitSlop={8}>
            <Text style={sh.action}>{ui.viewAll} ›</Text>
          </Pressable>
        </View>

        {q && gridRates.length === 0 ? (
          <NoResults query={query} lang={lang} />
        ) : (
          <View style={styles.grid}>
            {gridRates.map((r, i) => (
              <Pressable
                key={r.id}
                style={[styles.gridCard, { backgroundColor: TINTS[i % TINTS.length] }]}
                onPress={() => router.push('/(tabs)/price' as any)}
              >
                <Produce url={r.image_url} emoji={r.emoji} size={62} tint="transparent" radius={12} />
                <Text style={styles.gridName} numberOfLines={1}>{label(r)}</Text>
                <Text style={styles.gridPrice}>₹{r.today}/{r.unit}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* ── Your Favourite Items ── */}
        <View style={{ height: Spacing.xl }} />
        <SectionHeader
          title={ui.favTitle}
          icon={<Ionicons name="heart" size={18} color={Colors.primaryAccent} />}
          action={ui.viewAll}
          onPress={() => router.push({ pathname: '/(tabs)/price', params: { cat: 'favourite' } } as any)}
        />
        {favRates.length === 0 ? (
          <Text style={styles.empty}>{ui.favEmpty}</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.favRow}>
            {favRates.map((r, i) => (
              <Pressable key={r.id} style={styles.favItem} onPress={() => router.push('/(tabs)/price' as any)}>
                <Produce url={r.image_url} emoji={r.emoji} size={62} tint={TINTS[i % TINTS.length]} />
                <Text style={styles.favPrice}>₹{r.today}/{r.unit}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* ── Vizag Chicken Rates ── */}
        {chickenRates.length > 0 && (
          <>
            <View style={{ height: Spacing.xl }} />
            <View style={styles.rateHead}>
              <View style={{ flex: 1 }}>
                <View style={sh.left}>
                  <MaterialCommunityIcons name="food-drumstick" size={17} color={Colors.danger} />
                  <Text style={sh.title}>{ui.chickenTitle}</Text>
                </View>
                <Text style={styles.dateLine}>{dateLine}</Text>
              </View>
              <Pressable onPress={shareChickenRates} hitSlop={8} style={{ marginTop: 2 }}>
                <Ionicons name="share-social-outline" size={20} color={Colors.textSecondary} />
              </Pressable>
            </View>
            <View style={styles.chickenGrid}>
              {chickenRates.map((c, i) => (
                <View key={c.id} style={[styles.chickenCard, { backgroundColor: CHICKEN_TINTS[i % CHICKEN_TINTS.length] }]}>
                  <Produce url={c.image_url} emoji={c.emoji} size={68} tint="transparent" radius={14} />
                  <View style={styles.chickenInfo}>
                    <Text style={styles.chickenName} numberOfLines={1}>{label(c)}</Text>
                    <Text style={styles.chickenPrice} numberOfLines={1}>
                      ₹{c.today}<Text style={styles.chickenUnit}>/{c.unit}</Text>
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}

        {/* ── Shopping List ── */}
        <View style={{ height: Spacing.xl }} />
        <SectionHeader
          title={ui.shopTitle}
          icon={<Ionicons name="cart-outline" size={19} color={Colors.textPrimary} />}
          action={ui.seeAll}
          onPress={() => router.push('/(tabs)/shop' as any)}
        />
        {q && shopProducts.length === 0 ? <NoResults query={query} lang={lang} /> : (
        <View style={styles.shopGrid}>
          {shopProducts.map(p => (
            <View key={p.id} style={styles.shopCard}>
              <View style={styles.shopImgBox}>
                {p.image_url
                  ? <Image source={{ uri: p.image_url }} style={styles.shopImg} contentFit="cover" />
                  : <Text style={{ fontSize: 44 }}>{p.emoji}</Text>}
              </View>
              <View style={styles.shopBody}>
                <Text style={styles.shopName} numberOfLines={1}>{label(p)}</Text>
                <Text style={styles.shopUnit}>{p.unit}</Text>
                <View style={styles.shopFooter}>
                  <View style={styles.shopPriceRow}>
                    <Text style={styles.shopPrice}>₹{p.price}</Text>
                    {p.orig > p.price && <Text style={styles.shopOrig}>₹{p.orig}</Text>}
                  </View>
                  <Pressable
                    style={styles.viewBtn}
                    onPress={() => router.push({ pathname: '/shop-details', params: { id: p.id } } as any)}
                  >
                    <Text style={styles.viewBtnText}>{ui.view}</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ))}
        </View>
        )}

        {/* ── Best Buy Today ── */}
        <View style={{ height: Spacing.xl }} />
        <SectionHeader title={ui.bestBuyTitle} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bestRow}>
          {bestBuys.map((r, i) => (
            <Pressable key={r.id} style={styles.bestCard} onPress={() => router.push('/(tabs)/price' as any)}>
              <Pressable style={styles.bestHeart} onPress={() => toggleFav(r.id)} hitSlop={8}>
                <Ionicons
                  name={ids.includes(r.id) ? 'heart' : 'heart-outline'}
                  size={17}
                  color={ids.includes(r.id) ? Colors.danger : Colors.textMuted}
                />
              </Pressable>
              <Produce url={r.image_url} emoji={r.emoji} size={58} tint={TINTS[i % TINTS.length]} radius={12} />
              <Text style={styles.bestName} numberOfLines={1}>{label(r)}</Text>
              <Text style={styles.bestTe} numberOfLines={1}>{subLabel(r)}</Text>
              <View style={styles.bestPriceRow}>
                <Text style={styles.bestPrice}>₹{r.today}</Text>
                <Text style={styles.bestUnit}>/{r.unit}</Text>
                <Delta chg={r.chg} />
              </View>
            </Pressable>
          ))}
        </ScrollView>

        {/* ── Banner ── */}
        <View style={{ height: Spacing.xl }} />
        <BannerCarousel banners={banners} intervalMs={bannerIntervalMs} />

        {/* ── Today's Price Table ── */}
        <View style={{ height: Spacing.xl }} />
        <View style={styles.tableHead}>
          <Text style={[sh.title, { flex: 1 }]}>{ui.tableTitle}</Text>
          <Text style={styles.colToday}>{ui.today}</Text>
          <Text style={styles.colPrev}>{ui.yesterday}</Text>
        </View>
        {q && tableRates.length === 0 ? <NoResults query={query} lang={lang} /> : (
        <View style={styles.table}>
          {tableRates.map((r, i) => (
            <Pressable
              key={r.id}
              style={[styles.tableRow, i === tableRates.length - 1 && { borderBottomWidth: 0 }]}
              onPress={() => router.push('/(tabs)/price' as any)}
            >
              <Produce url={r.image_url} emoji={r.emoji} size={42} tint={TINTS[i % TINTS.length]} />
              <View style={styles.tableMeta}>
                <Text style={styles.tableName} numberOfLines={1}>{label(r)}</Text>
                {!!subLabel(r) && <Text style={styles.tableTe} numberOfLines={1}>{subLabel(r)}</Text>}
              </View>
              <View style={styles.todayCell}>
                <Text style={styles.tableToday} numberOfLines={1}>₹{r.today}/{r.unit}</Text>
                <Delta chg={r.chg} />
              </View>
              <Text style={styles.tablePrev}>₹{r.prev}/{r.unit}</Text>
            </Pressable>
          ))}
        </View>
        )}
      </ScrollView>

      {/* Location picker modal */}
      <Modal visible={locationModal} transparent animationType="fade" onRequestClose={() => setLocationModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={locModal.overlay}>
          <Pressable style={locModal.backdrop} onPress={() => setLocationModal(false)} />
          <View style={locModal.sheet}>
            <Text style={locModal.title}>Set your area</Text>
            <Text style={locModal.sub}>Type your neighbourhood, area or city name</Text>
            <TextInput
              style={locModal.input}
              placeholder="e.g. Gajuwaka, Vizag"
              placeholderTextColor={Colors.textMuted}
              value={locationInput}
              onChangeText={setLocationInput}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => {
                if (locationInput.trim()) { setCustomLocation(locationInput.trim()); setLocationModal(false); }
              }}
            />
            <Pressable
              style={[locModal.saveBtn, !locationInput.trim() && locModal.saveBtnDisabled]}
              onPress={() => {
                if (locationInput.trim()) { setCustomLocation(locationInput.trim()); setLocationModal(false); }
              }}
            >
              <Text style={locModal.saveBtnText}>Save</Text>
            </Pressable>
            {isCustom && (
              <Pressable style={locModal.gpsBtn} onPress={() => { resetToGPS(); setLocationModal(false); }}>
                <Ionicons name="locate-outline" size={14} color={Colors.primary} />
                <Text style={locModal.gpsBtnText}>Use GPS instead</Text>
              </Pressable>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },

  /* header */
  header: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, backgroundColor: Colors.surface },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // Box matches the artwork's 2.77 aspect, so "contain" fills it exactly and the
  // wordmark starts flush with the location row below rather than being
  // letterboxed and centred inside a wider box.
  logo: { width: 116, height: 42 },
  headerActions: { flexDirection: 'row', gap: Spacing.sm },
  circleBtn: {
    width: 38, height: 38, borderRadius: Radius.full,
    backgroundColor: Colors.surfaceAlt, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  circleBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2, alignSelf: 'flex-start' },
  locText: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textSecondary, maxWidth: '78%' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.surfaceAlt, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.lg, height: 46, marginTop: Spacing.md,
  },
  searchInput: { flex: 1, fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textPrimary, padding: 0 },

  /* rates grid */
  rateHead: { flexDirection: 'row', alignItems: 'flex-start', marginHorizontal: Spacing.lg, marginTop: Spacing.lg, marginBottom: Spacing.md, gap: Spacing.sm },
  dateLine: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginHorizontal: Spacing.lg },
  gridCard: {
    width: '31.3%', borderRadius: Radius.lg,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.sm, alignItems: 'center',
  },
  gridName: { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textPrimary, marginTop: 6 },
  gridPrice: { fontFamily: FontFamily.numBold, fontSize: FontSize.sm, color: Colors.textPrimary, marginTop: 1 },

  /* favourites */
  empty: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textMuted, marginHorizontal: Spacing.lg },
  favRow: { paddingHorizontal: Spacing.lg, gap: Spacing.md },
  favItem: { alignItems: 'center', gap: 6 },
  favPrice: { fontFamily: FontFamily.numMed, fontSize: FontSize.sm, color: Colors.textPrimary },

  /* chicken rates */
  chickenGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginHorizontal: Spacing.lg },
  chickenCard: {
    width: '47.6%', borderRadius: Radius.lg,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.sm,
  },
  chickenInfo:  { flex: 1 },
  chickenName:  { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: Colors.textPrimary },
  chickenPrice: { fontFamily: FontFamily.numBold, fontSize: FontSize.lg, color: Colors.primary, marginTop: 4 },
  chickenUnit:  { fontFamily: FontFamily.numMed, fontSize: FontSize.xs, color: Colors.primary },

  /* shopping list */
  shopGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginHorizontal: Spacing.lg },
  shopCard: {
    width: '47.6%', backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', ...Shadow.sm,
  },
  shopImgBox: { height: 112, backgroundColor: Colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  shopImg: { width: '100%', height: 112 },
  shopBody: { padding: Spacing.md },
  shopName: { fontFamily: FontFamily.semiBold, fontSize: FontSize.md, color: Colors.textPrimary },
  shopUnit: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 1 },
  shopFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.sm },
  shopPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  shopPrice: { fontFamily: FontFamily.numBold, fontSize: FontSize.md, color: Colors.textPrimary },
  shopOrig: { fontFamily: FontFamily.num, fontSize: FontSize.xs, color: Colors.textMuted, textDecorationLine: 'line-through' },
  viewBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  viewBtnText: { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textInverse },

  /* best buy */
  bestRow: { paddingHorizontal: Spacing.lg, gap: Spacing.sm, paddingBottom: 2 },
  bestCard: {
    width: 132, backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.border, padding: Spacing.md, alignItems: 'center', ...Shadow.sm,
  },
  bestHeart: { position: 'absolute', top: 8, right: 8, zIndex: 1 },
  bestName: { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textPrimary, marginTop: 6 },
  bestTe: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textMuted },
  bestPriceRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 4 },
  bestPrice: { fontFamily: FontFamily.numBold, fontSize: FontSize.md, color: Colors.textPrimary },
  bestUnit: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textMuted },

  /* banner */
  banner: { height: 118, marginHorizontal: Spacing.lg, borderRadius: Radius.xl },
  bannerDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, marginTop: Spacing.sm },
  bannerDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.border },
  bannerDotActive: { width: 14, backgroundColor: Colors.primaryAccent },

  /* price table */
  tableHead: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.md, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  colToday: { width: 104, textAlign: 'center', fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.primaryAccent },
  colPrev:  { width: 64, textAlign: 'center', fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textSecondary },
  table: { marginHorizontal: Spacing.lg },
  tableRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  tableMeta: { flex: 1 },
  tableName: { fontFamily: FontFamily.semiBold, fontSize: FontSize.sm, color: Colors.textPrimary },
  tableTe: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 1 },
  todayCell: { width: 104, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  tableToday: { textAlign: 'right', fontFamily: FontFamily.numBold, fontSize: FontSize.sm, color: Colors.textPrimary },
  tablePrev:  { width: 64, textAlign: 'right', fontFamily: FontFamily.num, fontSize: FontSize.sm, color: Colors.textMuted },
});

const locModal = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.overlay },
  sheet: { backgroundColor: Colors.surface, marginHorizontal: Spacing.xl, borderRadius: Radius.xl, padding: Spacing.xl, ...Shadow.lg },
  title: { fontFamily: FontFamily.bold, fontSize: FontSize.lg, color: Colors.textPrimary },
  sub: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 4, marginBottom: Spacing.lg },
  input: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg, paddingVertical: 12,
    fontFamily: FontFamily.regular, fontSize: FontSize.md, color: Colors.textPrimary,
  },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 13, alignItems: 'center', marginTop: Spacing.lg },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { fontFamily: FontFamily.semiBold, fontSize: FontSize.md, color: Colors.textInverse },
  gpsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: Spacing.md },
  gpsBtnText: { fontFamily: FontFamily.medium, fontSize: FontSize.sm, color: Colors.primary },
});
