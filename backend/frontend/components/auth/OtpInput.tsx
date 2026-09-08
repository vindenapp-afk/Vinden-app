/**
 * OtpInput — a 6-box one-time-code field (Figma OTP screens). Renders N boxes over a
 * single hidden numeric TextInput that captures the code (tap anywhere to focus).
 * DS-composed boxes; the input itself is a bare TextInput (the DS has no OTP atom).
 */
import React, { useRef } from 'react';
import { Pressable, TextInput } from 'react-native';
import { Box, Text } from '@hatch/ui';

export type OtpInputProps = {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  error?: boolean;
};

export function OtpInput({ value, onChange, length = 6, error }: OtpInputProps) {
  const ref = useRef<TextInput>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="Verification code">
      <Box flexDirection="row" gap={2} justifyContent="space-between">
        {Array.from({ length }, (_, i) => {
          const active = i === value.length;
          return (
            <Box
              key={i}
              flex={1}
              height={40}
              borderRadius={2}
              borderWidth={1}
              backgroundColor="surface"
              alignItems="center"
              justifyContent="center"
              borderColor={error ? 'danger' : active ? 'accent' : 'border'}
            >
              <Text variant="bodyStrong">{value[i] ?? ''}</Text>
            </Box>
          );
        })}
      </Box>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9]/g, '').slice(0, length))}
        keyboardType="number-pad"
        maxLength={length}
        autoFocus
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 40, opacity: 0 }}
      />
    </Pressable>
  );
}

export default OtpInput;
