import { Pressable, View } from "react-native";
import { ActionIcon } from "../../components/ActionIcon";
import { Text } from "@hatch/ui";
import { BottomSheet } from "../../components/BottomSheet";
import { HOME } from "./homeUi";

export type PostOption =
  | "send"
  | "share"
  | "save"
  | "link"
  | "mute"
  | "seeless"
  | "report"
  | "disconnect"
  | "edit"
  | "delete";

const LABEL: Record<PostOption, string> = {
  send: "Send",
  share: "Share",
  save: "Save",
  link: "Copy Link",
  mute: "Mute",
  seeless: "See Less",
  report: "Report",
  disconnect: "Disconnect",
  edit: "Edit",
  delete: "Delete",
};

function Item({
  id,
  label,
  onPress,
}: {
  id: PostOption;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        flex: 1,
        minWidth: 0,
        maxWidth: 64,
        alignItems: "center",
        gap: 10,
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor:
            id === "delete" || id === "report" ? "#ffebee" : "#edf2ff",
        }}
      >
        <ActionIcon
          name={id}
          size={25}
          color={id === "delete" || id === "report" ? "#e82735" : "#3558d5"}
        />
      </View>
      <Text
        style={{
          fontSize: 13,
          lineHeight: 18,
          minHeight: 36,
          color: HOME.dark,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Figma: Home/Post Options — round 48pt action icons with a label under each,
 * 24pt apart, in rows of up to five. Someone else's post gets Send / Share /
 * Save / Copy Link / Mute, then See Less / Report (/ Disconnect); your own gets
 * Send / Share / Save / Copy Link / Edit, then Delete.
 */
export function PostOptionsSheet({
  visible,
  own,
  saved,
  connected,
  onClose,
  onChoose,
}: {
  visible: boolean;
  own: boolean;
  saved?: boolean;
  connected?: boolean;
  onClose: () => void;
  onChoose: (option: PostOption) => void;
}) {
  const top: PostOption[] = own
    ? ["send", "share", "save", "link", "edit"]
    : ["send", "share", "save", "link", "mute"];
  const bottom: PostOption[] = own
    ? ["delete"]
    : connected
      ? ["seeless", "report", "disconnect"]
      : ["seeless", "report"];
  const row = (ids: PostOption[]) => (
    <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
      {ids.map((id) => (
        <Item
          key={id}
          id={id}
          label={id === "save" && saved ? "Unsave" : LABEL[id]}
          onPress={() => {
            onClose();
            onChoose(id);
          }}
        />
      ))}
    </View>
  );
  return (
    <BottomSheet visible={visible} onClose={onClose} bottomPad={16}>
      <View style={{ marginTop: 26, gap: 20, paddingHorizontal: 16 }}>
        {row(top)}
        {row(bottom)}
      </View>
    </BottomSheet>
  );
}
