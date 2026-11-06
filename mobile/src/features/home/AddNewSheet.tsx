import { Image, Pressable, View } from "react-native";
import { Text } from "@hatch/ui";
import { BottomSheet } from "../../components/BottomSheet";
import { FIcon } from "../../components/FIcon";
import { HOME } from "./homeUi";

/* eslint-disable @typescript-eslint/no-require-imports */
const ITEMS = [
  {
    id: "work",
    label: "Add Work",
    art: require("../../../assets/home/add-work.png"),
  },
] as const;

export type AddNewChoice = "post" | (typeof ITEMS)[number]["id"];

const pill = {
  minHeight: 44,
  borderRadius: 6,
  paddingHorizontal: 16,
  paddingVertical: 10,
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
} as const;

/**
 * Figma: Home/+ Add New — a centred stack of pills: the primary "New Post"
 * (blue) over five tinted shortcuts, 16pt apart.
 */
export function AddNewSheet({
  visible,
  onClose,
  onChoose,
}: {
  visible: boolean;
  onClose: () => void;
  onChoose: (choice: AddNewChoice) => void;
}) {
  const choose = (c: AddNewChoice) => {
    onClose();
    onChoose(c);
  };
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={{ marginTop: 22.5, alignItems: "center", gap: 16 }}>
        <Pressable
          onPress={() => choose("post")}
          accessibilityRole="button"
          style={{ ...pill, backgroundColor: HOME.blue }}
        >
          <FIcon name="plus" size={20} color="#ffffff" />
          <Text
            style={{
              fontSize: 16,
              fontFamily: "Graphik-Medium",
              color: "#ffffff",
            }}
          >
            New Post
          </Text>
        </Pressable>
        {ITEMS.map((it) => (
          <Pressable
            key={it.id}
            onPress={() => choose(it.id)}
            accessibilityRole="button"
            style={{
              ...pill,
              backgroundColor: HOME.chipBlueBg,
            }}
          >
            <Image
              source={it.art}
              style={{ width: 20, height: 20 }}
              resizeMode="contain"
            />
            <Text
              style={{
                fontSize: 16,
                fontFamily: "Graphik-Medium",
                color: HOME.blueText,
              }}
            >
              {it.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}
