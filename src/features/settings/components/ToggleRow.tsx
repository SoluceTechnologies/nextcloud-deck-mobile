import { Stack, Toggle, Typography } from '@/ui/components';

interface ToggleRowProps {
  label: string;
  hint: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}

export function ToggleRow({ label, hint, value, onValueChange }: ToggleRowProps) {
  return (
    <Stack direction="horizontal" vAlign="center" gap={12}>
      <Stack gap={2} style={{ flex: 1 }}>
        <Typography variant="body1">{label}</Typography>
        <Typography variant="caption" color="secondary">{hint}</Typography>
      </Stack>
      <Toggle accessibilityLabel={label} value={value} onValueChange={onValueChange} />
    </Stack>
  );
}
