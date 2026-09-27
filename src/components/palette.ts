export const COLORS: Record<string, string> = {
  red: '#ff453a',
  orange: '#ff8a1f',
  amber: '#ffb300',
  yellow: '#e6c300',
  lime: '#8bd12f',
  green: '#30c85a',
  teal: '#1fc2a8',
  cyan: '#2cb8e6',
  blue: '#3a82ff',
  indigo: '#6b5bff',
  purple: '#b04dff',
  pink: '#ff4d9a',
};

export const colorOf = (key: string) => COLORS[key] ?? COLORS.orange;

export const ICONS = [
  '💧', '🏃', '🚶', '🧘', '💪', '🚴', '🏊', '🛌', '📖', '✍️', '🎸', '🎹',
  '💻', '🧠', '🗣️', '🍎', '🥗', '☕', '🚭', '🍺', '📱', '🎮', '🍬', '💊',
  '🧹', '🪴', '🐕', '💰', '📝', '🎯', '⏰', '🙏', '😊', '❤️', '🌅', '🦷',
];
