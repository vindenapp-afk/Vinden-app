import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
type Draft = {
  name: string;
  description: string;
  categories: string[];
  visibility: string;
  posting: string;
  guidelines: string[];
  events: boolean;
  eventAccess: string;
  discussions: boolean;
  discussionAccess: string;
};
const KEY = "hatch-community-draft";
export async function saveCommunityDraft(draft: Draft) {
  const value = JSON.stringify(draft);
  if (Platform.OS === "web") localStorage.setItem(KEY, value);
  else await SecureStore.setItemAsync(KEY, value);
}
export async function loadCommunityDraft(): Promise<Draft | null> {
  const value =
    Platform.OS === "web"
      ? localStorage.getItem(KEY)
      : await SecureStore.getItemAsync(KEY);
  return value ? JSON.parse(value) : null;
}
