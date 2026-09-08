/**
 * PasswordField — labelled password input with a show/hide toggle. DS-composed
 * (Box + Icon + bare TextInput), since the DS `TextField` has no trailing-icon slot.
 */
import React, { useState } from 'react';
import { Pressable, TextInput, TextInputProps } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';

export type PasswordFieldProps = Omit<TextInputProps, 'style' | 'secureTextEntry'> & {
  label?: string;
  errorText?: string;
};

export function PasswordField({ label, errorText, ...rest }: PasswordFieldProps) {
  const theme = useTheme<Theme>();
  const [show, setShow] = useState(false);
  return (
    <Box gap={2}>
      {label ? <Text variant="bodyStrong">{label}</Text> : null}
      <Box
        flexDirection="row"
        alignItems="center"
        gap={2}
        borderWidth={1}
        borderRadius="full"
        minHeight={40}
        paddingHorizontal={3}
        backgroundColor="surface"
        borderColor={errorText ? 'danger' : 'border'}
      >
        <TextInput
          secureTextEntry={!show}
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={theme.colors.textSubtle}
          accessibilityLabel={label}
          style={{ flex: 1, fontSize: 16, color: theme.colors.text, padding: 0 }}
          {...rest}
        />
        <Pressable
          onPress={() => setShow((s) => !s)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={show ? 'Hide password' : 'Show password'}
        >
          <Icon name={show ? 'eyeOff' : 'eye'} size="sm" color="textMuted" />
        </Pressable>
      </Box>
      {errorText ? (
        <Text variant="caption" color="dangerText">
          {errorText}
        </Text>
      ) : null}
    </Box>
  );
}

export default PasswordField;
