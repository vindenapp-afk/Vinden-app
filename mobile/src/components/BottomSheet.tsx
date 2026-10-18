import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VindenProvider as HatchProvider } from "../brand/VindenProvider";

/**
 * Modal bottom sheet in the Figma style (Home/Filter Feeds, + Add New, Post
 * Options): page dimmed ~25%, white sheet with 20pt top corners and a 40×5
 * grab handle. `bottomPad` is the gap under the content above the safe area.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  bottomPad = 16,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  bottomPad?: number;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <HatchProvider mode="light">
        <KeyboardAvoidingView
          behavior={
            Platform.OS === "ios"
              ? "padding"
              : Platform.OS === "android"
                ? "height"
                : undefined
          }
          style={{ flex: 1, justifyContent: "flex-end" }}
        >
          <Pressable
            accessibilityLabel="Close"
            onPress={onClose}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "rgba(0,0,0,0.25)",
            }}
          />
          <View
            style={{
              maxHeight: "90%",
              width: "100%",
              maxWidth: Platform.OS === "web" ? 393 : undefined,
              alignSelf: "center",
              backgroundColor: "#ffffff",
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingBottom: insets.bottom + bottomPad,
            }}
          >
            <View
              style={{
                alignSelf: "center",
                width: 40,
                height: 5,
                borderRadius: 3,
                backgroundColor: "#c4c6cd",
                marginTop: 10,
              }}
            />
            {children}
          </View>
        </KeyboardAvoidingView>
      </HatchProvider>
    </Modal>
  );
}
