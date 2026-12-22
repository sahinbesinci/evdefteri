// Turkish genitive suffix with an apostrophe, e.g. Kübra'nın, Şahin'in, Ufuk'un.
export function possessive(name: string): string {
  const vowels = [...name.toLocaleLowerCase("tr-TR")].filter((letter) => "aeıioöuü".includes(letter));
  const last = vowels.at(-1) ?? "e";
  const suffix = "aı".includes(last) ? "ın" : "ei".includes(last) ? "in" : "ou".includes(last) ? "un" : "ün";
  return `${name}'${"aeıioöuü".includes(name.slice(-1).toLocaleLowerCase("tr-TR")) ? "n" : ""}${suffix}`;
}
