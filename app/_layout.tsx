import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { useFonts } from "expo-font";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef } from "react";
import { Platform, View } from "react-native";
import { Provider, useDispatch, useSelector } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { api, decodeToken, imgUrl, loadToken } from "../lib/api";
import * as Notifications from "../lib/notifications";
import { AppDispatch, persistor, store } from "../store";
import {
  loginSuccess,
  selectAuth,
  setAvatarUrl,
  setHydrated,
} from "../store/authSlice";
import {
  CartItem,
  addToCart,
  clearCart,
  selectCartItems,
} from "../store/cartSlice";
import { setFavourites } from "../store/favouritesSlice";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

SplashScreen.preventAutoHideAsync();

// Matches the in-app splash background so nothing flashes between the native
// splash, redux-persist rehydration and the first rendered screen.
const SPLASH_BACKGROUND = "#1B5E20";

/** Rehydrates auth state and favourites from AsyncStorage on every app launch */
function AuthLoader() {
  const dispatch = useDispatch<AppDispatch>();
  useEffect(() => {
    (async () => {
      let loggedIn = false;
      try {
        const token = await loadToken();
        if (token) {
          const payload = decodeToken(token);
          if (payload) {
            const name =
              (await AsyncStorage.getItem("user_name")) ||
              `User ${payload.phone.slice(-4)}`;
            dispatch(
              loginSuccess({
                token,
                id: payload.id,
                phone: payload.phone,
                name,
              }),
            );
            // Restore saved avatar URL (stored locally after upload)
            const savedAvatar = await AsyncStorage.getItem("user_avatar");
            if (savedAvatar) dispatch(setAvatarUrl(imgUrl(savedAvatar)));
            loggedIn = true;
          }
        }
      } catch {
        // expired / corrupt token — stay logged out
      } finally {
        // Auth isn't persisted by redux-persist, so screens deciding where to
        // route on launch (splash/get-started) need to know this check is done.
        dispatch(setHydrated());
      }

      if (!loggedIn) return;

      // Load favourites from API (non-fatal if it fails)
      try {
        const ids = await api.get<string[]>("/api/favorites");
        dispatch(setFavourites(ids));
      } catch {}
      // Load cart from API
      try {
        const items = await api.get<CartItem[]>("/api/cart");
        if (items.length > 0) {
          dispatch(clearCart());
          items.forEach((item) => dispatch(addToCart(item)));
        }
      } catch {}
    })();
  }, [dispatch]);
  return null;
}

/** Watches cart state and debounces PUT /api/cart after any change */
function CartSyncer() {
  const { isLoggedIn } = useSelector(selectAuth);
  const items = useSelector(selectCartItems);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isLoggedIn) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api.put("/api/cart", { items }).catch(() => {});
    }, 600);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [items, isLoggedIn]);

  return null;
}

/** Requests permission, registers Expo push token, and handles notification taps */
function PushRegistrar() {
  const { isLoggedIn } = useSelector(selectAuth);

  // Notification tap → navigate to the relevant screen
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as Record<
          string,
          any
        >;
        if (data?.type === "order" && data.orderId) {
          router.push({
            pathname: "/order-tracking",
            params: { id: data.orderId },
          } as any);
        } else if (data?.type === "price_drop") {
          router.push("/saved-favourites" as any);
        }
      },
    );
    return () => sub.remove();
  }, []);

  // Register push token whenever user logs in
  useEffect(() => {
    if (!isLoggedIn) return;
    (async () => {
      if (!Device.isDevice) return; // push tokens don't work on simulators

      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
          name: "YZAG Fresh",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#3AA655",
        });
      }

      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== "granted") return;

      const projectId =
        Constants.easConfig?.projectId ??
        (Constants.expoConfig?.extra as any)?.eas?.projectId;
      const tokenData = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined,
      );
      await api.post("/api/push-tokens", {
        token: tokenData.data,
        platform: "expo",
      });
    })().catch(() => {});
  }, [isLoggedIn]);

  return null;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_700Bold,
  });

  // Hiding on layout rather than in an effect: an effect fires after the render
  // commit but before the first frame is painted, so the native splash was going
  // away while the tree was still laying out -- that was the white flash.
  const onLayoutRootView = useCallback(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <View
      style={{ flex: 1, backgroundColor: SPLASH_BACKGROUND }}
      onLayout={onLayoutRootView}
    >
      <Provider store={store}>
        {/* loading={null} rendered nothing while redux-persist rehydrated, which
          showed as a blank white screen after the native splash had already
          been dismissed. Hold the splash colour instead. */}
        <PersistGate
          persistor={persistor}
          loading={
            <View style={{ flex: 1, backgroundColor: SPLASH_BACKGROUND }} />
          }
        >
          <>
            <AuthLoader />
            <CartSyncer />
            <PushRegistrar />
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen
                name="shop-details"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="market-detail"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="rythu-bazars"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="local-markets"
                options={{ presentation: "card" }}
              />
              <Stack.Screen name="cart" options={{ presentation: "card" }} />
              <Stack.Screen
                name="checkout-address"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="checkout-payment"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="order-success"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="order-tracking"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="notifications"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="my-orders"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="saved-favourites"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="addresses"
                options={{ presentation: "card" }}
              />
              <Stack.Screen name="support" options={{ presentation: "card" }} />
              <Stack.Screen
                name="about-us"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="edit-profile"
                options={{ presentation: "card" }}
              />
              <Stack.Screen
                name="razorpay-checkout"
                options={{ presentation: "fullScreenModal" }}
              />
            </Stack>
          </>
        </PersistGate>
      </Provider>
    </View>
  );
}
