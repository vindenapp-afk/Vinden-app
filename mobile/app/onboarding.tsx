import { useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import OnboardingFlow from "../src/features/onboarding/OnboardingFlow";
import { useAuth } from "../src/state/AuthProvider";
import type { OnboardingData } from "../src/features/onboarding/types";

export default function OnboardingRoute() {
  const { finishOnboarding } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleComplete = async (data: OnboardingData) => {
    if (busy) return;
    setBusy(true);
    try {
      const session = await finishOnboarding(data);
      if (session?.route === "home") router.replace("/(tabs)/home");
    } catch (err: any) {
      Alert.alert(
        "Could not finish onboarding",
        err?.message || "Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return <OnboardingFlow onComplete={handleComplete} />;
}
