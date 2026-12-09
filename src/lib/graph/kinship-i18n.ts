import type { KinshipLineageSide, KinshipResult } from "./types";

export type KinshipLanguage = "en" | "hi" | "mr";

export type CanonicalKinshipKey =
  | "self"
  | "father"
  | "mother"
  | "parent"
  | "son"
  | "daughter"
  | "child"
  | "paternal_grandfather"
  | "paternal_grandmother"
  | "paternal_grandparent"
  | "maternal_grandfather"
  | "maternal_grandmother"
  | "maternal_grandparent"
  | "grandfather"
  | "grandmother"
  | "grandparent"
  | "grandson"
  | "granddaughter"
  | "grandchild"
  | "elder_brother"
  | "younger_brother"
  | "brother"
  | "elder_sister"
  | "younger_sister"
  | "sister"
  | "sibling"
  | "half_brother_maternal"
  | "half_sister_maternal"
  | "half_sibling_maternal"
  | "half_brother_paternal"
  | "half_sister_paternal"
  | "half_sibling_paternal"
  | "half_sibling"
  | "step_sibling"
  | "paternal_uncle_elder"
  | "paternal_uncle_younger"
  | "paternal_uncle"
  | "paternal_aunt_spouse"
  | "paternal_aunt_blood"
  | "paternal_aunt_husband"
  | "maternal_uncle"
  | "maternal_uncle_spouse"
  | "maternal_aunt_blood"
  | "maternal_aunt_husband"
  | "aunt_uncle"
  | "aunt_uncle_marriage"
  | "cousin_paternal_uncle_son"
  | "cousin_paternal_uncle_daughter"
  | "cousin_paternal_aunt_son"
  | "cousin_paternal_aunt_daughter"
  | "cousin_maternal_uncle_son"
  | "cousin_maternal_uncle_daughter"
  | "cousin_maternal_aunt_son"
  | "cousin_maternal_aunt_daughter"
  | "cousin_paternal"
  | "cousin_maternal"
  | "cousin"
  | "nephew_brother_side"
  | "niece_brother_side"
  | "nephew_sister_side"
  | "niece_sister_side"
  | "nephew"
  | "niece"
  | "niece_nephew"
  | "niece_nephew_marriage"
  | "husband"
  | "wife"
  | "spouse"
  | "father_in_law"
  | "mother_in_law"
  | "parent_in_law"
  | "son_in_law"
  | "daughter_in_law"
  | "child_in_law"
  | "brother_in_law"
  | "sister_in_law"
  | "sibling_in_law"
  | "related_by_marriage";

interface LocalizedEntry {
  en: string;
  hi: string;
  mr: string;
}

/**
 * Single canonical dictionary: graph resolves ONCE to CanonicalKinshipKey,
 * and this table translates cleanly into English, Hindi, and Marathi.
 */
export const KINSHIP_DICTIONARY: Record<CanonicalKinshipKey, LocalizedEntry> = {
  self: { en: "Self", hi: "Swayam (स्वयं)", mr: "Swataha (स्वतः)" },
  father: { en: "Father", hi: "Pita (पिता)", mr: "Vadil (वडील)" },
  mother: { en: "Mother", hi: "Maa (माँ)", mr: "Aai (आई)" },
  parent: { en: "Parent", hi: "Mata-Pita (माता-पिता)", mr: "Palak (पालक)" },
  son: { en: "Son", hi: "Beta (बेटा)", mr: "Mulga (मुलगा)" },
  daughter: { en: "Daughter", hi: "Beti (बेटी)", mr: "Mulgi (मुलगी)" },
  child: { en: "Child", hi: "Santaan (संतान)", mr: "Apatya (अपत्य)" },

  paternal_grandfather: {
    en: "Paternal Grandfather",
    hi: "Dada (दादा)",
    mr: "Ajoba (आजोबा)",
  },
  paternal_grandmother: {
    en: "Paternal Grandmother",
    hi: "Dadi (दादी)",
    mr: "Aaji (आजी)",
  },
  paternal_grandparent: {
    en: "Paternal Grandparent",
    hi: "Dada / Dadi (दादा / दादी)",
    mr: "Ajoba / Aaji (आजोबा / आजी)",
  },
  maternal_grandfather: {
    en: "Maternal Grandfather",
    hi: "Nana (नाना)",
    mr: "Nana / Ajoba (नाना / आजोबा)",
  },
  maternal_grandmother: {
    en: "Maternal Grandmother",
    hi: "Nani (नानी)",
    mr: "Nani / Aaji (नानी / आजी)",
  },
  maternal_grandparent: {
    en: "Maternal Grandparent",
    hi: "Nana / Nani (नाना / नानी)",
    mr: "Nana / Nani (नाना / नानी)",
  },
  grandfather: {
    en: "Grandfather",
    hi: "Dada / Nana (दादा / नाना)",
    mr: "Ajoba (आजोबा)",
  },
  grandmother: {
    en: "Grandmother",
    hi: "Dadi / Nani (दादी / नानी)",
    mr: "Aaji (आजी)",
  },
  grandparent: {
    en: "Grandparent",
    hi: "Dada-Dadi / Nana-Nani",
    mr: "Ajoba-Aaji (आजोबा-आजी)",
  },
  grandson: { en: "Grandson", hi: "Pota / Nati (पोता)", mr: "Natu (नातू)" },
  granddaughter: {
    en: "Granddaughter",
    hi: "Poti / Natin (पोती)",
    mr: "Naat (नात)",
  },
  grandchild: {
    en: "Grandchild",
    hi: "Pota / Poti (पोता / पोती)",
    mr: "Natu / Naat (नातू / नात)",
  },

  elder_brother: {
    en: "Elder Brother",
    hi: "Bade Bhai / Bhaiya (भैया)",
    mr: "Dada / Thorle Bhau (दादा)",
  },
  younger_brother: {
    en: "Younger Brother",
    hi: "Chhota Bhai (छोटा भाई)",
    mr: "Dhakta Bhau (धाकटा भाऊ)",
  },
  brother: { en: "Brother", hi: "Bhai (भाई)", mr: "Bhau (भाऊ)" },
  elder_sister: {
    en: "Elder Sister",
    hi: "Didi (दीदी)",
    mr: "Tai (ताई)",
  },
  younger_sister: {
    en: "Younger Sister",
    hi: "Chhoti Bahin (छोटी बहन)",
    mr: "Dhakti Bahin (धाकटी बहीण)",
  },
  sister: { en: "Sister", hi: "Bahin (बहन)", mr: "Bahin (बहीण)" },
  sibling: { en: "Sibling", hi: "Bhai / Bahin (भाई / बहन)", mr: "Bhau / Bahin (भाऊ / बहीण)" },

  half_brother_maternal: {
    en: "Half-Brother (Mom's side)",
    hi: "Bhai — Maa ki taraf (माँ की तरफ भाई)",
    mr: "Savatra Bhau — Aai kadun (आईकडून भाऊ)",
  },
  half_sister_maternal: {
    en: "Half-Sister (Mom's side)",
    hi: "Bahin — Maa ki taraf (माँ की तरफ बहन)",
    mr: "Savatra Bahin — Aai kadun (आईकडून बहीण)",
  },
  half_sibling_maternal: {
    en: "Half-Sibling (Mom's side)",
    hi: "Bhai/Bahin — Maa ki taraf",
    mr: "Savatra Bhau/Bahin — Aai kadun",
  },
  half_brother_paternal: {
    en: "Half-Brother (Dad's side)",
    hi: "Bhai — Pita ki taraf (पिता की तरफ भाई)",
    mr: "Savatra Bhau — Vadilankadun (वडिलांकडून भाऊ)",
  },
  half_sister_paternal: {
    en: "Half-Sister (Dad's side)",
    hi: "Bahin — Pita ki taraf (पिता की तरफ बहन)",
    mr: "Savatra Bahin — Vadilankadun (वडिलांकडून बहीण)",
  },
  half_sibling_paternal: {
    en: "Half-Sibling (Dad's side)",
    hi: "Bhai/Bahin — Pita ki taraf",
    mr: "Savatra Bhau/Bahin — Vadilankadun",
  },
  half_sibling: {
    en: "Half-Sibling",
    hi: "Sautela Bhai / Bahin",
    mr: "Savatra Bhau / Bahin",
  },
  step_sibling: {
    en: "Step-Sibling",
    hi: "Sautela Bhai / Bahin",
    mr: "Savatra Bhau / Bahin",
  },

  paternal_uncle_elder: {
    en: "Paternal Uncle (Elder)",
    hi: "Tauji (ताऊजी)",
    mr: "Thorle Kaka (थोरले काका)",
  },
  paternal_uncle_younger: {
    en: "Paternal Uncle",
    hi: "Chacha (चाचा)",
    mr: "Kaka (काका)",
  },
  paternal_uncle: {
    en: "Paternal Uncle",
    hi: "Chacha / Tauji (चाचा / ताऊजी)",
    mr: "Kaka (काका)",
  },
  paternal_aunt_spouse: {
    en: "Aunt (Paternal Uncle's Wife)",
    hi: "Chachi / Taiji (चाची / ताईजी)",
    mr: "Kaku (काकू)",
  },
  paternal_aunt_blood: {
    en: "Paternal Aunt",
    hi: "Bua (बुआ)",
    mr: "Atya (आत्या)",
  },
  paternal_aunt_husband: {
    en: "Uncle (Paternal Aunt's Husband)",
    hi: "Fufaji (फूफाजी)",
    mr: "Atoba / Mama (आतोबा)",
  },
  maternal_uncle: {
    en: "Maternal Uncle",
    hi: "Mama (मामा)",
    mr: "Mama (मामा)",
  },
  maternal_uncle_spouse: {
    en: "Aunt (Maternal Uncle's Wife)",
    hi: "Mami (मामी)",
    mr: "Mami (मामी)",
  },
  maternal_aunt_blood: {
    en: "Maternal Aunt",
    hi: "Mausi (मौसी)",
    mr: "Maushi (मावशी)",
  },
  maternal_aunt_husband: {
    en: "Uncle (Maternal Aunt's Husband)",
    hi: "Mausa (मौसा)",
    mr: "Mavsa / Kaka (मावसा)",
  },
  aunt_uncle: {
    en: "Aunt / Uncle",
    hi: "Chacha / Mama / Bua / Mausi",
    mr: "Kaka / Mama / Atya / Maushi",
  },
  aunt_uncle_marriage: {
    en: "Aunt / Uncle (by marriage)",
    hi: "Chachi / Mami / Fufa / Mausa",
    mr: "Kaku / Mami / Atoba / Mavsa",
  },

  cousin_paternal_uncle_son: {
    en: "Paternal 1st Cousin",
    hi: "Chachera Bhai (चचेरा भाई)",
    mr: "Chulat Bhau (चुलत भाऊ)",
  },
  cousin_paternal_uncle_daughter: {
    en: "Paternal 1st Cousin",
    hi: "Chacheri Bahin (चचेरी बहन)",
    mr: "Chulat Bahin (चुलत बहीण)",
  },
  cousin_paternal_aunt_son: {
    en: "Paternal 1st Cousin",
    hi: "Fufera Bhai (फुफेरा भाई)",
    mr: "Ate Bhau (आते भाऊ)",
  },
  cousin_paternal_aunt_daughter: {
    en: "Paternal 1st Cousin",
    hi: "Fuferi Bahin (फुफेरी बहन)",
    mr: "Ate Bahin (आते बहीण)",
  },
  cousin_maternal_uncle_son: {
    en: "Maternal 1st Cousin",
    hi: "Mamera Bhai (ममेरा भाई)",
    mr: "Mame Bhau (मामे भाऊ)",
  },
  cousin_maternal_uncle_daughter: {
    en: "Maternal 1st Cousin",
    hi: "Mameri Bahin (ममेरी बहन)",
    mr: "Mame Bahin (मामे बहीण)",
  },
  cousin_maternal_aunt_son: {
    en: "Maternal 1st Cousin",
    hi: "Mausera Bhai (मौसेरा भाई)",
    mr: "Mavas Bhau (मावस भाऊ)",
  },
  cousin_maternal_aunt_daughter: {
    en: "Maternal 1st Cousin",
    hi: "Mauseri Bahin (मौसेरी बहन)",
    mr: "Mavas Bahin (मावस बहीण)",
  },
  cousin_paternal: {
    en: "Paternal 1st Cousin",
    hi: "Chachera / Fufera Cousin",
    mr: "Chulat / Ate Bhau-Bahin",
  },
  cousin_maternal: {
    en: "Maternal 1st Cousin",
    hi: "Mamera / Mausera Cousin",
    mr: "Mame / Mavas Bhau-Bahin",
  },
  cousin: { en: "1st Cousin", hi: "Cousin (चचेरा/ममेरा)", mr: "Chulat / Mavas Bhau-Bahin" },

  nephew_brother_side: {
    en: "Nephew",
    hi: "Bhatija (भतीजा)",
    mr: "Putanya / Bhacha (पुतण्या)",
  },
  niece_brother_side: {
    en: "Niece",
    hi: "Bhatiji (भतीजी)",
    mr: "Putani / Bhachi (पुतणी)",
  },
  nephew_sister_side: {
    en: "Nephew",
    hi: "Bhanja (भांजा)",
    mr: "Bhacha (भाचा)",
  },
  niece_sister_side: {
    en: "Niece",
    hi: "Bhanji (भांजी)",
    mr: "Bhachi (भाची)",
  },
  nephew: { en: "Nephew", hi: "Bhatija / Bhanja", mr: "Putanya / Bhacha" },
  niece: { en: "Niece", hi: "Bhatiji / Bhanji", mr: "Putani / Bhachi" },
  niece_nephew: {
    en: "Niece / Nephew",
    hi: "Bhatija-Bhatiji / Bhanja-Bhanji",
    mr: "Putanya-Putani / Bhacha-Bhachi",
  },
  niece_nephew_marriage: {
    en: "Niece / Nephew (by marriage)",
    hi: "Bhatija / Bhanja (विवाह से)",
    mr: "Putanya / Bhacha (नात्याने)",
  },

  husband: { en: "Husband", hi: "Pati (पति)", mr: "Pati / Navra (पती)" },
  wife: { en: "Wife", hi: "Patni (पत्नी)", mr: "Patni / Bayko (पत्नी)" },
  spouse: {
    en: "Spouse / Partner",
    hi: "Jeevansathi (जीवनसाथी)",
    mr: "Jeevansathi (जीवनसाथी)",
  },
  father_in_law: { en: "Father-in-law", hi: "Sasur (ससुर)", mr: "Sasre (सासरे)" },
  mother_in_law: { en: "Mother-in-law", hi: "Saas (सास)", mr: "Sasu (सासू)" },
  parent_in_law: {
    en: "Parent-in-law",
    hi: "Saas / Sasur (सास / ससुर)",
    mr: "Sasu / Sasre (सासू / सासरे)",
  },
  son_in_law: { en: "Son-in-law", hi: "Damad (दामाद)", mr: "Javai (जावई)" },
  daughter_in_law: { en: "Daughter-in-law", hi: "Bahu (बहू)", mr: "Soon (सून)" },
  child_in_law: {
    en: "Child-in-law",
    hi: "Bahu / Damad (बहू / दामाद)",
    mr: "Soon / Javai (सून / जावई)",
  },
  brother_in_law: {
    en: "Brother-in-law",
    hi: "Sala / Jija / Devar (साला / जीजा)",
    mr: "Mehuna / Dir (मेव्हणा / दीर)",
  },
  sister_in_law: {
    en: "Sister-in-law",
    hi: "Bhabhi / Sali / Nanand (भाभी / साली)",
    mr: "Vahini / Mehvni / Nanand (वहिनी)",
  },
  sibling_in_law: {
    en: "Sibling-in-law",
    hi: "Bhabhi / Jija / Sala-Sali",
    mr: "Vahini / Mehuna / Dir-Nanand",
  },
  related_by_marriage: {
    en: "Related by marriage",
    hi: "Rishtedar (विवाह द्वारा)",
    mr: "Natelya / Soyarik (सोयरीक)",
  },
};

export function translateKinship(
  result: KinshipResult,
  lang: KinshipLanguage
): string {
  const entry = result.canonicalKey
    ? KINSHIP_DICTIONARY[result.canonicalKey as CanonicalKinshipKey]
    : undefined;

  if (entry) return entry[lang];
  if (lang === "en") return result.label;

  // Dynamic multi-generation fallback (e.g., Great-Great-Grandparents or 2nd+ Cousins)
  const side: KinshipLineageSide = result.lineageSide;
  if (result.upSteps >= 3 && result.downSteps === 0) {
    const greats = result.upSteps - 2;
    if (lang === "hi") {
      const base = side === "maternal" ? "Nana/Nani" : "Dada/Dadi";
      return `${"Par-".repeat(greats)}${base}`;
    }
    return `${"Pan-".repeat(greats)}${side === "maternal" ? "Ajoba/Aaji (Mat.)" : "Ajoba/Aaji"}`;
  }
  if (result.upSteps === 0 && result.downSteps >= 3) {
    const greats = result.downSteps - 2;
    return lang === "hi"
      ? `${"Par-".repeat(greats)}Pota/Poti`
      : `${"Pan-".repeat(greats)}Natu/Naat`;
  }
  if (result.upSteps >= 2 && result.downSteps >= 2) {
    const sideLabel =
      lang === "hi"
        ? side === "maternal"
          ? "Maa ki taraf"
          : side === "paternal"
            ? "Pita ki taraf"
            : ""
        : side === "maternal"
          ? "Aai kadun"
          : side === "paternal"
            ? "Vadilankadun"
            : "";
    return sideLabel ? `${result.label} (${sideLabel})` : result.label;
  }

  return result.label;
}
