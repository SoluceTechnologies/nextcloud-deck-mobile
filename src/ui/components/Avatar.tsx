import React from 'react';
import { Image, View } from 'react-native';
import { useTheme } from 'expo-router';
import Typography from './Typography';

interface AvatarProps {
  uri?: string | null;
  name?: string;
  size?: number;
}

const TINTS = ['#2563eb', '#c2410c', '#7c3aed', '#be185d', '#0f766e', '#4d7c0f', '#b45309', '#475569'];

function tintOf(name: string): string {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  return TINTS[hash % TINTS.length];
}

function initials(name?: string): string {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

function Avatar({ uri, name, size = 40 }: AvatarProps) {
  const { colors } = useTheme();
  const radius = size / 2;

  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: radius }} />;
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: name ? tintOf(name) : colors.textTertiary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Typography variant="body2" color="light" style={{ fontSize: size * 0.4, lineHeight: size }}>
        {initials(name)}
      </Typography>
    </View>
  );
}

export default React.memo(Avatar);
