import { createLucideIcon } from 'lucide-react-native';

// Lucide has no open trash can: this is its Trash2 with the lid lifted.
export const TrashOpen = createLucideIcon('TrashOpen', [
  ['path', { d: 'M10 14v4', key: 'line-left' }],
  ['path', { d: 'M14 14v4', key: 'line-right' }],
  ['path', { d: 'M19 10v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V10z', key: 'can' }],
  ['path', { d: 'M3 7l17.4-4.7', key: 'lid' }],
  ['path', { d: 'M8.8 5.4l-.6-2.1L14 1.8l.6 2.1', key: 'handle' }],
]);
