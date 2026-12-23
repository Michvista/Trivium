/** "Ẹ̀fọ́ rírò" and "efo riro" both become "efo riro". Used on what we save and on what people type. */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
