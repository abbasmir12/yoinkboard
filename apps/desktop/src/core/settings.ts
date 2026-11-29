// Persistent settings (desktop-hub Req 5.2, voice-assistant Req 6). Corrupt or unknown → defaults.
import { z } from 'zod';

export const SettingsSchema = z.strictObject({
  v: z.literal(1),
  pushMode: z.boolean(),
  voice: z.boolean().default(true),
  assistant: z.boolean().default(true),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = { v: 1, pushMode: false, voice: true, assistant: true };

export function parseSettings(text: string | null): Settings {
  if (!text) return DEFAULT_SETTINGS;
  try {
    const r = SettingsSchema.safeParse(JSON.parse(text));
    return r.success ? r.data : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const serializeSettings = (s: Settings): string => JSON.stringify(s, null, 2);
