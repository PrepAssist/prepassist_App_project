import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Dimensions, Platform, ActivityIndicator, Alert, Linking } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import useColors from "@/hooks/useColors";
import Feather from 'react-native-vector-icons/Feather';
import ReactNativeHapticFeedback from "react-native-haptic-feedback";
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") };

import { auth, db } from "@/lib/firebase";
import { doc, updateDoc, setDoc, increment, onSnapshot } from "firebase/firestore";
import {
  initializeStoreKit,
  purchaseProduct,
  purchaseSubscription,
  setupIAPListeners,
  restoreUserPurchases,
  IOS_PRODUCTS
} from "@/lib/iap";

const getRazorpayCheckout = () => {
  try {
    const mod = require('react-native-razorpay');
    return mod.default || mod;
  } catch (e) {
    console.log('Razorpay checkout module unavailable:', e);
    return null;
  }
};

const { width } = Dimensions.get("window");

export default function UpgradeScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const [selectedPack, setSelectedPack] = useState(__DEV__ ? 1 : 80);
  const [loading, setLoading] = useState(false);
  const [currentTier, setCurrentTier] = useState<string>("free");
  const [userStorageLimit, setUserStorageLimit] = useState<number>(0);
  const [hasCloudNotesState, setHasCloudNotesState] = useState<boolean>(false);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;
    
    const unsubscribe = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setCurrentTier((data.tier || "free").toLowerCase());
        setUserStorageLimit(data.storageLimitBytes || 0);
        setHasCloudNotesState(!!data.hasCloudNotes);
      }
    });
    return () => unsubscribe();
  }, []);

  const baseLimit = currentTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (currentTier === 'pro' ? (1024 * 1024 * 1024) : 0);
  const totalLimit = baseLimit + userStorageLimit;
  const maxLimit = currentTier === 'ultimate' ? (3 * 1024 * 1024 * 1024) : (currentTier === 'pro' ? (2 * 1024 * 1024 * 1024) : (1024 * 1024 * 1024));
  const hasReachedMaxStorage = totalLimit >= maxLimit;

  useEffect(() => {
    if (Platform.OS !== "ios") return;

    let cleanupListeners: (() => void) | undefined;

    const setupIAP = async () => {
      try {
        setLoading(true);
        await initializeStoreKit();
        cleanupListeners = setupIAPListeners(
          ({ purchase, result }) => {
            setLoading(false);
            
            const getPlanName = (id: string) => {
              switch(id) {
                case IOS_PRODUCTS.CLOUD_VAULT: return "Cloud Vault";
                case IOS_PRODUCTS.ULTIMATE: return "Ultimate";
                case IOS_PRODUCTS.PRO: return "UPSC Pro";
                case IOS_PRODUCTS.STARTER: return "Starter";
                case IOS_PRODUCTS.CREDIT_1: return "1 AI Credit";
                case IOS_PRODUCTS.CREDIT_40: return "40 AI Credits";
                case IOS_PRODUCTS.CREDIT_100: return "100 AI Credits";
                case IOS_PRODUCTS.CREDIT_260: return "260 AI Credits";
                case IOS_PRODUCTS.CREDIT_80: return "80 AI Credits";
                case IOS_PRODUCTS.CREDIT_170: return "170 AI Credits";
                case IOS_PRODUCTS.CREDIT_280: return "280 AI Credits";
                case IOS_PRODUCTS.CREDIT_399: return "399 AI Credits";
                default: return "Credit Pack";
              }
            };

            navigation.replace("PaymentSuccess", {
              plan: getPlanName(result.productId),
              amount: (result.amount || 0).toString(),
              credits: (result.creditsAdded || 0).toString()
            });
          },
          (error) => {
            setLoading(false);
            if (error?.code === 'E_DEVELOPER_ERROR' && __DEV__) {
              return;
            } else if (error?.code !== 'E_USER_CANCELLED' && error?.message?.indexOf('cancelled') === -1) {
              console.error("[IAP] Listener error:", error);
              Alert.alert("Purchase Failed", error?.message || "An error occurred during the transaction.");
            } else {
              console.warn("[IAP] Purchase cancelled by user:", error);
            }
          }
        );
      } catch (err) {
        console.warn("[IAP] Failed to initialize StoreKit:", err);
      } finally {
        setLoading(false);
      }
    };

    setupIAP();

    return () => {
      if (cleanupListeners) cleanupListeners();
    };
  }, []);

  const handleRestorePurchases = async () => {
    Haptics.impactAsync();
    setLoading(true);
    try {
      const restoredCount = await restoreUserPurchases(
        ({ productId, result }) => {
          console.log(`[IAP] Successfully restored product: ${productId}`);
        },
        (error) => {
          console.log("[IAP] Restore item error (expected in simulator):", error);
        }
      );
      Alert.alert(
        "Restore Complete",
        restoredCount > 0 
          ? `Successfully restored ${restoredCount} subscription entitlements.`
          : "No active subscriptions found to restore."
      );
    } catch (err: any) {
      Alert.alert("Restore Failed", err.message || "Failed to restore purchases.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpgrade = async (tier: string) => {
    Haptics.impactAsync();

    const user = auth.currentUser;
    if (!user) {
      Alert.alert("Error", "Please login to subscribe.");
      return;
    }

    if (tier === "Cloud Vault" && hasReachedMaxStorage) {
      const displayMax = currentTier === 'ultimate' ? "3 GB" : (currentTier === 'pro' ? "2 GB" : "1 GB");
      Alert.alert("Limit Reached", `You have reached the maximum storage limit (${displayMax}) for your plan. To add new notes, please clear up space in your Cloud Vault.`);
      return;
    }

    if (Platform.OS === "ios") {
      setLoading(true);
      try {
        let productId = "";
        let isSub = false;

        if (tier === "Starter") {
          productId = IOS_PRODUCTS.STARTER;
          isSub = true;
        } else if (tier === "UPSC Pro") {
          productId = IOS_PRODUCTS.PRO;
          isSub = true;
        } else if (tier === "Ultimate") {
          productId = IOS_PRODUCTS.ULTIMATE;
          isSub = true;
        } else if (tier === "Cloud Vault") {
          productId = IOS_PRODUCTS.CLOUD_VAULT;
          isSub = true;
        } else if (tier === "Top Up 1") {
          productId = IOS_PRODUCTS.CREDIT_1;
        } else if (tier === "Top Up 40") {
          productId = IOS_PRODUCTS.CREDIT_40;
        } else if (tier === "Top Up 100") {
          productId = IOS_PRODUCTS.CREDIT_100;
        } else if (tier === "Top Up 260") {
          productId = IOS_PRODUCTS.CREDIT_260;
        } else if (tier === "Top Up 80") {
          productId = IOS_PRODUCTS.CREDIT_80;
        } else if (tier === "Top Up 170") {
          productId = IOS_PRODUCTS.CREDIT_170;
        } else if (tier === "Top Up 280") {
          productId = IOS_PRODUCTS.CREDIT_280;
        } else if (tier === "Top Up 399") {
          productId = IOS_PRODUCTS.CREDIT_399;
        }

        if (!productId) {
          throw new Error("Invalid product selected.");
        }

        if (isSub) {
          await purchaseSubscription(productId);
        } else {
          await purchaseProduct(productId);
        }
      } catch (error: any) {
        setLoading(false);
        if (error?.code === 'E_DEVELOPER_ERROR' && __DEV__) {
          return;
        } else if (error?.code !== 'E_USER_CANCELLED' && error?.message?.indexOf('cancelled') === -1) {
          Alert.alert("Purchase Error", error.message || "Failed to launch purchase sheet.");
        }
      }
      return;
    }

    let amountPaise = 0;
    let creditsToAdd = 0;

    if (tier === "Starter") {
      amountPaise = 1000;
      creditsToAdd = 1;
    } else if (tier === "UPSC Pro") {
      amountPaise = 39900;
      creditsToAdd = 100;
    } else if (tier === "Ultimate") {
      amountPaise = 69900;
      creditsToAdd = 200;
    } else if (tier === "Cloud Vault") {
      amountPaise = 14900;
      creditsToAdd = 0;
    } else if (tier === "Top Up 1") {
      amountPaise = 1000;
      creditsToAdd = 1;
    } else if (tier === "Top Up 40") {
      amountPaise = 9900;
      creditsToAdd = 40;
    } else if (tier === "Top Up 100") {
      amountPaise = 19900;
      creditsToAdd = 100;
    } else if (tier === "Top Up 260") {
      amountPaise = 49900;
      creditsToAdd = 260;
    } else if (tier === "Top Up 80") {
      amountPaise = 9900;
      creditsToAdd = 80;
    } else if (tier === "Top Up 170") {
      amountPaise = 19900;
      creditsToAdd = 170;
    } else if (tier === "Top Up 280") {
      amountPaise = 29900;
      creditsToAdd = 280;
    } else if (tier === "Top Up 399") {
      amountPaise = 39900;
      creditsToAdd = 399;
    }

    try {
      const response = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Basic cnpwX2xpdmVfVDUwc0NDY3VJR01vQWI6UHRVa2d6QWtwNVdmZnZpRklPNDdneDNi"
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: "INR",
          receipt: "receipt_" + user.uid.slice(0, 10) + "_" + Date.now(),
        })
      });

      const orderData = await response.json();
      if (!orderData.id) throw new Error("Failed to generate Order ID");

      const RazorpayCheckout = getRazorpayCheckout();
      if (!RazorpayCheckout) {
        Alert.alert("Error", "Could not initiate payment. Please try again.");
        return;
      }

      const options = {
        description: `${tier} Access`,
        image: 'https://i.imgur.com/3g7nmJC.png',
        currency: 'INR',
        key: 'rzp_live_T50sCCcuIGMoAb',
        amount: amountPaise,
        name: 'PrepAssist',
        order_id: orderData.id,
        prefill: { email: user.email || '', contact: '', name: user.displayName || 'Aspirant' },
        theme: { color: colors.primary }
      };

      RazorpayCheckout.open(options).then(async (data: any) => {
        const userRef = doc(db, "users", user.uid);
        const updatePayload: any = { credits: increment(creditsToAdd) };
        if (tier === "Cloud Vault") {
          updatePayload.hasCloudNotes = true;
        } else if (!tier.includes("Top Up")) {
          if (tier === "UPSC Pro") updatePayload.tier = "pro";
          else if (tier === "Ultimate") updatePayload.tier = "ultimate";
          else if (tier === "Starter") updatePayload.tier = "starter";
          else updatePayload.tier = tier.toLowerCase();
        }

        await setDoc(userRef, updatePayload, { merge: true });

        const paymentRef = doc(db, "payments", data.razorpay_payment_id);
        const finalAmount = amountPaise / 100;
        await setDoc(paymentRef, {
          userId: user.uid,
          amount: finalAmount,
          currency: "INR",
          planName: tier,
          status: "SUCCESS",
          orderId: orderData.id,
          paymentId: data.razorpay_payment_id,
          signature: data.razorpay_signature,
          date: new Date(),
          credits: creditsToAdd
        });

        navigation.replace("PaymentSuccess", { plan: tier, amount: finalAmount.toString(), credits: creditsToAdd.toString() } as never);
      }).catch((error: any) => {
        console.log("Payment cancelled", error);
      });

    } catch (e: any) {
      console.error(e);
      Alert.alert("Notice", "We're launching on the App Store soon! Pro access will be available then.");
    }
  };

  const topUpPricing: any = {
    1: { price: 10 },
    80: { price: 99 },
    170: { price: 199 },
    280: { price: 299 },
    399: { price: 399 }
  };

  const FeatureItem = ({ text, active = true }: any) => (
    <View style={styles.featureRow}>
      <Feather name="check" size={16} color={active ? "#10B981" : colors.mutedForeground} style={{ opacity: active ? 1 : 0.5 }} />
      <Text style={[styles.featureText, { color: active ? colors.foreground : colors.mutedForeground }]}>{text}</Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={["top"]}>
      
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.foreground }]}>Upgrade Tier</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.closeBtn, { backgroundColor: colors.card }]}>
          <Feather name="x" size={20} color={colors.foreground} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        <View style={styles.heroWrap}>
          <Text style={[styles.heroTitle, { color: colors.foreground }]}>Supercharge your Output.</Text>
          <Text style={[styles.heroDesc, { color: colors.mutedForeground }]}>
            Access hyper-optimized analysis, unlimited semantic querying, and granular Mains evaluation arrays.
          </Text>
        </View>

        {/* Starter Tier (Simulations Only) */}
        {__DEV__ && (
          <View style={[styles.planCard, { backgroundColor: colors.card, borderColor: "#0ea5e9", shadowColor: "#0ea5e9", shadowOpacity: 0.1, shadowRadius: 10 }]}>
            <Text style={[styles.planName, { color: colors.foreground }]}>Starter Monthly</Text>
            <Text style={[styles.planDesc, { color: "#0ea5e9" }]}>A trial expansion array to test the primary capabilities live.</Text>
            <Text style={[styles.planPrice, { color: colors.foreground }]}>₹10<Text style={{ fontSize: 14, color: colors.mutedForeground }}> / month</Text></Text>

            <View style={styles.featuresList}>
              <FeatureItem text="1 AI Credit natively" />
              <FeatureItem text="Trial Pipeline Execution" />
              <FeatureItem text="Entry-level Analytics" />
            </View>

            <View style={{ alignItems: "center", marginBottom: 12 }}>
              <Text style={{ fontSize: 10, color: colors.mutedForeground, textAlign: "center" }}>
                Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 6 }}>
                <TouchableOpacity onPress={() => Linking.openURL('https://www.prepassist.in/privacy-policy')}>
                  <Text style={{ fontSize: 10, color: "#0ea5e9", textDecorationLine: "underline" }}>Privacy Policy</Text>
                </TouchableOpacity>
                <Text style={{ fontSize: 10, color: colors.mutedForeground, marginHorizontal: 6 }}>•</Text>
                <TouchableOpacity onPress={() => Linking.openURL(Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : 'https://www.prepassist.in/terms')}>
                  <Text style={{ fontSize: 10, color: "#0ea5e9", textDecorationLine: "underline" }}>Terms of Use</Text>
                </TouchableOpacity>
              </View>
            </View>
            <TouchableOpacity style={[styles.btn, { backgroundColor: "#0ea5e9" }]} onPress={() => handleUpgrade("Starter")}>
              <Text style={styles.btnText}>Unlock Starter</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Pro Tier */}
        <View style={[styles.planCard, { backgroundColor: colors.card, borderColor: "#6366F1", shadowColor: "#6366F1", shadowOpacity: 0.2, shadowRadius: 20, marginTop: 24 }]}>
          <View style={styles.popularBadge}>
            <Text style={styles.popularText}>MOST POPULAR</Text>
          </View>
          <Text style={[styles.planName, { color: colors.foreground }]}>UPSC Pro Monthly</Text>
          <Text style={[styles.planDesc, { color: "#6366F1" }]}>Aggressive extraction logic unlocking the full potential of Semantic AI.</Text>
          <Text style={[styles.planPrice, { color: colors.foreground }]}>₹399<Text style={{ fontSize: 14, color: colors.mutedForeground }}> / month</Text></Text>

          <View style={styles.featuresList}>
            <FeatureItem text="100 AI Credits natively" />
            <FeatureItem text="1 GB AI Vector Database Storage" />
            <FeatureItem text="Limited Recordings courses" />
            <FeatureItem text="Vision AI Mains Evaluator Access" />
          </View>

          <View style={{ alignItems: "center", marginBottom: 12 }}>
            <Text style={{ fontSize: 10, color: colors.mutedForeground, textAlign: "center" }}>
              Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 6 }}>
              <TouchableOpacity onPress={() => Linking.openURL('https://www.prepassist.in/privacy-policy')}>
                <Text style={{ fontSize: 10, color: "#6366F1", textDecorationLine: "underline" }}>Privacy Policy</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 10, color: colors.mutedForeground, marginHorizontal: 6 }}>•</Text>
              <TouchableOpacity onPress={() => Linking.openURL(Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : 'https://www.prepassist.in/terms')}>
                <Text style={{ fontSize: 10, color: "#6366F1", textDecorationLine: "underline" }}>Terms of Use</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={[styles.btn, { backgroundColor: "#6366F1" }]} onPress={() => handleUpgrade("UPSC Pro")}>
            <Text style={styles.btnText}>Upgrade to Pro</Text>
          </TouchableOpacity>
        </View>

        {/* Ultimate Tier */}
        <View style={[styles.planCard, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 24 }]}>
          <Text style={[styles.planName, { color: colors.foreground }]}>Ultimate Monthly</Text>
          <Text style={[styles.planDesc, { color: colors.mutedForeground }]}>Maximum compute limits strictly tailored for extreme intensive preparation.</Text>
          <Text style={[styles.planPrice, { color: colors.foreground }]}>₹699<Text style={{ fontSize: 14, color: colors.mutedForeground }}> / month</Text></Text>

          <View style={styles.featuresList}>
            <FeatureItem text="200 AI Credits natively" />
            <FeatureItem text="2 GB AI Vector Database Storage" />
            <FeatureItem text="Unlimited Recording courses" />
            <FeatureItem text="Access to future Library" />
          </View>

          <View style={{ alignItems: "center", marginBottom: 12 }}>
            <Text style={{ fontSize: 10, color: colors.mutedForeground, textAlign: "center" }}>
              Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 6 }}>
              <TouchableOpacity onPress={() => Linking.openURL('https://www.prepassist.in/privacy-policy')}>
                <Text style={{ fontSize: 10, color: colors.foreground, textDecorationLine: "underline" }}>Privacy Policy</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 10, color: colors.mutedForeground, marginHorizontal: 6 }}>•</Text>
              <TouchableOpacity onPress={() => Linking.openURL(Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : 'https://www.prepassist.in/terms')}>
                <Text style={{ fontSize: 10, color: colors.foreground, textDecorationLine: "underline" }}>Terms of Use</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={[styles.btn, { backgroundColor: colors.foreground }]} onPress={() => handleUpgrade("Ultimate")}>
            <Text style={[styles.btnText, { color: colors.background }]}>Select Ultimate</Text>
          </TouchableOpacity>
        </View>

        {/* Cloud Vault Storage Expansion */}
        <View style={[styles.planCard, { backgroundColor: "rgba(14, 165, 233, 0.05)", borderColor: "rgba(14, 165, 233, 0.3)", marginTop: 24 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <View style={{ paddingHorizontal: 10, paddingVertical: 4, backgroundColor: "rgba(14, 165, 233, 0.1)", borderRadius: 12, borderWidth: 1, borderColor: "rgba(14, 165, 233, 0.2)" }}>
              <Text style={{ color: "#0ea5e9", fontSize: 10, textTransform: "uppercase", letterSpacing: 1 }}>Storage Expansion</Text>
            </View>
          </View>
          <Text style={[styles.planName, { color: colors.foreground }]}>Cloud Vault Monthly</Text>
          <Text style={[styles.planDesc, { color: colors.mutedForeground }]}>Unlock the full power of native Document Tracking. Bypass the Free Tier restrictions and securely upload an additional 1 GB of encrypted PDFs directly into your Firebase Cloud Storage container.</Text>
          <Text style={[styles.planPrice, { color: colors.foreground }]}>₹149<Text style={{ fontSize: 14, color: colors.mutedForeground }}> / month</Text></Text>

          <View style={styles.featuresList}>
            <FeatureItem text="+1 GB Storage per Unlock" active={true} />
            <FeatureItem text="Permanent File Lifetime" active={true} />
            <FeatureItem text="Zero Data Archiving" active={true} />
            <FeatureItem text="Memory-Weight Analytics" active={true} />
          </View>

          <View style={{ alignItems: "center", marginBottom: 12 }}>
            <Text style={{ fontSize: 10, color: colors.mutedForeground, textAlign: "center" }}>
              Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 6 }}>
              <TouchableOpacity onPress={() => Linking.openURL('https://www.prepassist.in/privacy-policy')}>
                <Text style={{ fontSize: 10, color: "#0ea5e9", textDecorationLine: "underline" }}>Privacy Policy</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 10, color: colors.mutedForeground, marginHorizontal: 6 }}>•</Text>
              <TouchableOpacity onPress={() => Linking.openURL(Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : 'https://www.prepassist.in/terms')}>
                <Text style={{ fontSize: 10, color: "#0ea5e9", textDecorationLine: "underline" }}>Terms of Use</Text>
              </TouchableOpacity>
            </View>
          </View>
           {hasReachedMaxStorage ? (
            <View style={{ marginTop: 12, alignItems: "center" }}>
              <View style={{ backgroundColor: "rgba(239, 68, 68, 0.1)", borderColor: "rgba(239, 68, 68, 0.2)", borderWidth: 1, padding: 12, borderRadius: 12, marginBottom: 12, width: "100%" }}>
                <Text style={{ color: "#EF4444", fontSize: 11, fontWeight: "bold", textAlign: "center", lineHeight: 16 }}>
                  You have reached the maximum storage limit for your plan. To add new notes, please clear up space in your Cloud Vault.
                </Text>
              </View>
              <TouchableOpacity disabled style={[styles.btn, { backgroundColor: colors.border }]} onPress={() => {}}>
                <Text style={[styles.btnText, { color: colors.mutedForeground }]}>Limit Reached</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={[styles.btn, { backgroundColor: "#0ea5e9" }]} onPress={() => handleUpgrade("Cloud Vault")}>
              <Text style={styles.btnText}>{hasCloudNotesState ? "Extend Cloud Vault (+1GB)" : "Unlock Cloud Vault"}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Instant Top Ups */}
        <View style={[styles.topupSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.topupTitle, { color: colors.foreground }]}>Instant Credit Top-ups</Text>
          <Text style={[styles.topupDesc, { color: colors.mutedForeground }]}>Buy instant non-expiring AI Credit bundles for one-off extraction workloads.</Text>

          <View style={styles.topupTabs}>
            {[1, 80, 170, 280, 399]
              .filter(amt => amt !== 1 || __DEV__)
              .map(amt => (
                <TouchableOpacity
                  key={amt}
                  onPress={() => setSelectedPack(amt)}
                  style={[styles.topupTab, {
                    backgroundColor: selectedPack === amt ? "#6366F1" : colors.background,
                    borderColor: selectedPack === amt ? "#6366F1" : colors.border
                  }]}
                >
                  <Text style={[styles.topupTabText, { color: selectedPack === amt ? "#fff" : colors.mutedForeground }]}>{amt}</Text>
                </TouchableOpacity>
              ))}
          </View>

          <View style={styles.topupFooter}>
            <View>
              <Text style={styles.topupLabel}>TOTAL COST</Text>
              <Text style={[styles.topupPrice, { color: colors.foreground }]}>₹{topUpPricing[selectedPack].price}</Text>
            </View>
            <TouchableOpacity style={styles.topupBtn} onPress={() => handleUpgrade(`Top Up ${selectedPack}`)}>
              <Text style={styles.topupBtnText}>Purchase Pack</Text>
            </TouchableOpacity>
          </View>
        </View>

        {Platform.OS === "ios" && (
          <View style={{ marginTop: 24, paddingHorizontal: 10, alignItems: "center" }}>
            <Text style={{ fontSize: 11, color: colors.mutedForeground, textAlign: "center", lineHeight: 16, marginBottom: 8 }}>
              Subscription renews automatically unless cancelled at least 24 hours before the end of the current billing period.
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" }}>
              <TouchableOpacity onPress={() => Linking.openURL(Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : 'https://www.prepassist.in/terms')}>
                <Text style={{ fontSize: 11, color: "#6366F1", textDecorationLine: "underline" }}>Terms of Use</Text>
              </TouchableOpacity>
              <Text style={{ fontSize: 11, color: colors.mutedForeground, marginHorizontal: 8 }}>•</Text>
              <TouchableOpacity onPress={() => Linking.openURL('https://www.prepassist.in/privacy-policy')}>
                <Text style={{ fontSize: 11, color: "#6366F1", textDecorationLine: "underline" }}>Privacy Policy</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {Platform.OS === "ios" && (
          <TouchableOpacity 
            style={[styles.restoreBtn, { borderColor: colors.border }]}
            onPress={handleRestorePurchases}
          >
            <Feather name="refresh-cw" size={16} color={colors.mutedForeground} />
            <Text style={[styles.restoreBtnText, { color: colors.mutedForeground }]}>Restore Purchases</Text>
          </TouchableOpacity>
        )}

      </ScrollView>
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: "#fff" }]}>Processing Purchase...</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: "rgba(150,150,150,0.1)", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 24, },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  content: { padding: 20, paddingBottom: 60 },
  heroWrap: { alignItems: "center", paddingVertical: 24 },
  heroTitle: { fontSize: 32, marginBottom: 12, textAlign: "center", letterSpacing: -1 },
  heroDesc: { fontSize: 15, textAlign: "center", lineHeight: 22, paddingHorizontal: 10 },

  planCard: { padding: 24, borderRadius: 24, borderWidth: 1, marginTop: 16, position: "relative" },
  popularBadge: { position: "absolute", top: -12, left: "50%", transform: [{ translateX: -40 }], backgroundColor: "#6366F1", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  popularText: { color: "#fff", fontSize: 10, letterSpacing: 1 },
  planName: { fontSize: 24, marginBottom: 8, marginTop: 8 },
  planDesc: { fontSize: 13, marginBottom: 24, lineHeight: 20 },
  planPrice: { fontSize: 40, letterSpacing: -1, marginBottom: 24 },
  featuresList: { gap: 16, marginBottom: 32 },
  featureRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  featureText: { fontSize: 14, flex: 1 },
  btn: { width: "100%", paddingVertical: 16, borderRadius: 16, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 15, letterSpacing: 0.5 },

  topupSection: { marginTop: 32, padding: 24, borderRadius: 24, borderWidth: 1 },
  topupTitle: { fontSize: 20, marginBottom: 8 },
  topupDesc: { fontSize: 13, marginBottom: 24, lineHeight: 20 },
  topupTabs: { flexDirection: "row", gap: 8, marginBottom: 24 },
  topupTab: { flex: 1, paddingVertical: 16, borderRadius: 16, borderWidth: 1, alignItems: "center" },
  topupTabText: { fontSize: 18, },
  topupFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  topupLabel: { fontSize: 10, color: "#94a3b8", letterSpacing: 1, marginBottom: 4 },
  topupPrice: { fontSize: 28, },
  topupBtn: { backgroundColor: "#10B981", paddingHorizontal: 24, paddingVertical: 14, borderRadius: 16 },
  topupBtnText: { color: "#fff", fontSize: 14, },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    },
  restoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 32,
    paddingVertical: 16,
    borderWidth: 1,
    borderRadius: 16,
    borderStyle: "dashed",
  },
  restoreBtnText: {
    fontSize: 14,
    }
});
