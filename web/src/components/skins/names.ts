import type { TranslationKey } from '@/i18n/I18nProvider';
import { worldSkin, type SkinId } from '@/appearance/worldSkins';

/** A skin's name as the app shows it: the one it was given if it was made on the device, else the built-in's. */
export function skinName(
  t: (key: TranslationKey) => string,
  id: string,
): string {
  return worldSkin(id)?.name ?? t(`skins.${id as SkinId | 'none'}.name`);
}
