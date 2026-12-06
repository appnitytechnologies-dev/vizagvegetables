import { Redirect, useLocalSearchParams } from 'expo-router';

/** Landing route for shared product links: https://www.yzagfresh.com/shop/<id>
 *
 *  expo-router builds its linking configuration from the file tree, so the URL
 *  path has to exist as a route for the link to resolve. The product screen
 *  lives at /shop-details?id=... and is reached from inside the app too, so
 *  rather than move it this route exists purely to translate the public URL
 *  into that internal one.
 *
 *  This covers a cold start and a warm start identically, which is why there is
 *  no Linking.getInitialURL / addEventListener anywhere: expo-router already
 *  resolves the opening URL on launch and subsequent URLs while running, and
 *  handling them again by hand would navigate twice.
 *
 *  An id that is missing or malformed falls through to the shop tab instead of
 *  opening a details screen that would only fail to load. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ShopLinkRedirect() {
  const { id } = useLocalSearchParams<{ id?: string }>();

  if (!id || !UUID.test(id)) {
    return <Redirect href={'/(tabs)/shop' as any} />;
  }

  return <Redirect href={{ pathname: '/shop-details', params: { id } } as any} />;
}
