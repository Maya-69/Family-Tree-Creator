# Kinship Terminology Reference (English · Hindi · Marathi)

All relationship labels in KinWeave map from the family graph into a **single canonical `KinshipKey`**, which is then translated into English (`en`), Hindi (`hi`), or Marathi (`mr`) from `src/lib/graph/kinship-i18n.ts`.

## 1. Parents, Grandparents & Descendants

| Canonical Key | English | Hindi (हिन्दी) | Marathi (मराठी) |
| :--- | :--- | :--- | :--- |
| `self` | Self | Swayam (स्वयं) | Swataha (स्वतः) |
| `father` | Father | Pita / Papa (पिता) | Vadil / Baba (वडील) |
| `mother` | Mother | Mata / Maa (माता / माँ) | Aai (आई) |
| `parent` | Parent | Mata-Pita (माता-पिता) | Palak (पालक) |
| `son` | Son | Beta (बेटा) | Mulga (मुलगा) |
| `daughter` | Daughter | Beti (बेटी) | Mulgi (मुलगी) |
| `child` | Child | Santaan (संतान) | Apatya (अपत्य) |
| `paternal_grandfather` | Paternal Grandfather | Dada (दादा) | Ajoba (आजोबा) |
| `paternal_grandmother` | Paternal Grandmother | Dadi (दादी) | Aaji (आजी) |
| `maternal_grandfather` | Maternal Grandfather | Nana (नाना) | Nana / Ajoba (नाना / आजोबा) |
| `maternal_grandmother` | Maternal Grandmother | Nani (नानी) | Nani / Aaji (नानी / आजी) |
| `grandson` | Grandson | Pota / Nati (पोता / नाती) | Natu (नातू) |
| `granddaughter` | Granddaughter | Poti / Natin (पोती / नातिन) | Naat (नात) |

## 2. Siblings & Half-Siblings

| Canonical Key | English | Hindi (हिन्दी) | Marathi (मराठी) |
| :--- | :--- | :--- | :--- |
| `elder_brother` | Elder Brother | Bade Bhai / Bhaiya (बड़े भाई) | Dada / Thorle Bhau (दादा / थोरले भाऊ) |
| `younger_brother` | Younger Brother | Chhote Bhai (छोटे भाई) | Dhakta Bhau (धाकटा भाऊ) |
| `brother` | Brother | Bhai (भाई) | Bhau (भाऊ) |
| `elder_sister` | Elder Sister | Didi / Badi Bahin (दीदी) | Tai / Thorli Bahin (ताई / थोरली बहीण) |
| `younger_sister` | Younger Sister | Chhoti Bahin (छोटी बहन) | Dhakti Bahin (धाकटी बहीण) |
| `sister` | Sister | Bahin (बहन) | Bahin (बहीण) |
| `half_brother_maternal` | Half-Brother (Mom's side) | Sautela Bhai — Maa ki taraf (माँ की तरफ भाई) | Savatra Bhau — Aai kadun (आईकडून सावत्र भाऊ) |
| `half_sister_maternal` | Half-Sister (Mom's side) | Sauteli Bahin — Maa ki taraf (माँ की तरफ बहन) | Savatra Bahin — Aai kadun (आईकडून सावत्र बहीण) |
| `half_brother_paternal` | Half-Brother (Dad's side) | Sautela Bhai — Pita ki taraf (पिता की तरफ भाई) | Savatra Bhau — Vadilankadun (वडिलांकडून सावत्र भाऊ) |
| `half_sister_paternal` | Half-Sister (Dad's side) | Sauteli Bahin — Pita ki taraf (पिता की तरफ बहन) | Savatra Bahin — Vadilankadun (वडिलांकडून सावत्र बहीण) |

## 3. Aunts & Uncles (Blood & Marriage)

| Canonical Key | English | Hindi (हिन्दी) | Marathi (मराठी) |
| :--- | :--- | :--- | :--- |
| `paternal_uncle_elder` | Paternal Uncle (Elder) | Tauji (ताऊजी) | Thorle Kaka (थोरले काका) |
| `paternal_uncle_younger` | Paternal Uncle (Younger) | Chacha (चाचा) | Kaka (काका) |
| `paternal_uncle` | Paternal Uncle | Chacha / Tau (चाचा / ताऊ) | Kaka (काका) |
| `paternal_aunt_spouse` | Aunt (Paternal Uncle's Wife) | Chachi / Tai (चाची / ताई) | Kaku (काकू) |
| `paternal_aunt_blood` | Paternal Aunt (Dad's Sister) | Bua (बुआ) | Atya (आत्या) |
| `paternal_aunt_husband` | Uncle (Paternal Aunt's Husband) | Fufaji (फूफाजी) | Atoba / Mama (आतोबा / मामा) |
| `maternal_uncle` | Maternal Uncle (Mom's Brother) | Mama (मामा) | Mama (मामा) |
| `maternal_uncle_spouse` | Aunt (Maternal Uncle's Wife) | Mami (मामी) | Mami (मामी) |
| `maternal_aunt_blood` | Maternal Aunt (Mom's Sister) | Mausi (मौसी) | Maushi (मावशी) |
| `maternal_aunt_husband` | Uncle (Maternal Aunt's Husband) | Mausa (मौसा) | Mavsa / Kaka (मावसा / काका) |

## 4. Cousins, Nieces, Nephews & In-Laws

| Canonical Key | English | Hindi (हिन्दी) | Marathi (मराठी) |
| :--- | :--- | :--- | :--- |
| `cousin_paternal_uncle_son` | Cousin (Dad's Brother's Son) | Chachera Bhai (चचेरा भाई) | Chulat Bhau (चुलत भाऊ) |
| `cousin_paternal_uncle_daughter` | Cousin (Dad's Brother's Daughter) | Chacheri Bahin (चचेरी बहन) | Chulat Bahin (चुलत बहीण) |
| `cousin_paternal_aunt_son` | Cousin (Dad's Sister's Son) | Fufera Bhai (फुफेरा भाई) | Ate Bhau (आते भाऊ) |
| `cousin_paternal_aunt_daughter` | Cousin (Dad's Sister's Daughter) | Fuferi Bahin (फुफेरी बहन) | Ate Bahin (आते बहीण) |
| `cousin_maternal_uncle_son` | Cousin (Mom's Brother's Son) | Mamera Bhai (ममेरा भाई) | Mame Bhau (मामे भाऊ) |
| `cousin_maternal_uncle_daughter` | Cousin (Mom's Brother's Daughter) | Mameri Bahin (ममेरी बहन) | Mame Bahin (मामे बहीण) |
| `cousin_maternal_aunt_son` | Cousin (Mom's Sister's Son) | Mausera Bhai (मौसेरा भाई) | Mavas Bhau (मावस भाऊ) |
| `cousin_maternal_aunt_daughter` | Cousin (Mom's Sister's Daughter) | Mauseri Bahin (मौसेरी बहन) | Mavas Bahin (मावस बहीण) |
| `nephew_brother_side` | Nephew (Brother's Son) | Bhatija (भतीजा) | Putanya / Bhacha (पुतण्या / भाचा) |
| `niece_brother_side` | Niece (Brother's Daughter) | Bhatiji (भतीजी) | Putani / Bhachi (पुतणी / भाची) |
| `nephew_sister_side` | Nephew (Sister's Son) | Bhanja (भांजा) | Bhacha (भाचा) |
| `niece_sister_side` | Niece (Sister's Daughter) | Bhanji (भांजी) | Bhachi (भाची) |
| `husband` | Husband | Pati (पति) | Navra / Pati (नवरा / पती) |
| `wife` | Wife | Patni (पत्नी) | Bayko / Patni (बायको / पत्नी) |
| `father_in_law` | Father-in-law | Sasur (ससुर) | Sasre (सासरे) |
| `mother_in_law` | Mother-in-law | Saas (सास) | Sasu (सासू) |
| `son_in_law` | Son-in-law | Damad (दामाद) | Javai (जावई) |
| `daughter_in_law` | Daughter-in-law | Bahu (बहू) | Soon (सून) |
| `brother_in_law` | Brother-in-law | Sala / Jija / Devar (साला / जीजा / देवर) | Mehuna / Dir / Bhavoji (मेव्हणा / दीर) |
| `sister_in_law` | Sister-in-law | Bhabhi / Sali / Nanand (भाभी / साली / ननद) | Vahini / Mehvni / Nanand (वहिनी / मेव्हणी) |
