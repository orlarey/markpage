---
title: Le sceau
subtitle: Un code QR signé pour prouver qu'un document vient bien de son émetteur
author: Yann Orlarey
organization: EMERAUDE (GRAME/INRIA/INSA)
date: 12 décembre 2026
document-style: article-a4
language: fr
---

::: toc+
- **Objet** — rendre vérifiable, avec un téléphone, qu'une facture, un devis ou un reçu vient bien de son émetteur.
- **Le principe** — deux vérifications : le fichier, octet pour octet ; ou, sur papier, les champs.
- **Ce qui est signé** — le type, les champs typés, à l'alphabet propre à chaque nature, l'identifiant, l'heure déclarée, l'empreinte.
- **L'empreinte des octets** — un emplacement réservé, dont le contenu est déterminé par le sceau, dessiné par markpage dans un état graphique neuf.
- **Ce que les revues ont fait abandonner** — l'empreinte du texte, le décodage du dessin, le contrôle des seuls pixels d'avant le scellement.
- **Le format** — le payload, le domaine, la clé publiée, la révocation, les règles d'analyse.
- **Sceller** — un rendu hors ligne, des champs relus, un PDF contrôlé jusque dans les pixels du rendu final, une clé bien gardée.
- **Vérifier** — sur une origine dédiée ; le fichier d'abord ; deux verdicts ; les clés retenues par l'appareil.
- **Ce que la phase 1 garantit, et ce qu'elle ne garantit pas** — dit sans détour.
- **Dix ans de conservation** — ce que l'émetteur doit faire pour que ses documents restent vérifiables.
- **Le journal (phase 2)** — ce qu'il doit établir, et les exigences de sa conception.
- **Vie privée** — ce que voient markpage, l'émetteur et l'appareil du destinataire.
- **Le sceau et la signature PAdES**
- **Règles d'interprétation** — les points précis sur lesquels deux implémentations pourraient diverger.
- **Décisions, points ouverts, phases**
:::

# Objet

Une petite organisation (l'association ASSA-AZEKKA de `STYLE-STORE-SPEC.md`) émet des courriers, des devis, des factures, des reçus fiscaux et des attestations. Son destinataire doit pouvoir s'assurer qu'un document vient bien d'elle et n'a pas été modifié ; la fraude type est la vraie facture recopiée avec un autre IBAN.

La signature PAdES d'un PDF répond à la question, mais elle demande un certificat payant d'une autorité reconnue, ne se vérifie guère qu'avec Acrobat Reader, et disparaît à l'impression. Cette spécification définit un mécanisme plus léger, inspiré du 2D-Doc français : le **sceau**, un code QR signé, vérifiable avec un téléphone, sans certificat.

Sceau
:   Un code QR imprimé dans le document. Il porte le type du document, des champs, un identifiant, l'empreinte des octets du PDF, et la signature de l'émetteur sur l'ensemble.

Émetteur
:   Celui qui scelle, identifié par un **nom de domaine** qu'il contrôle (`assa-azekka.fr`), où il publie sa clé publique.

Champs
:   Les données du document que le vérificateur affiche (numéro, montant, IBAN), pour que le destinataire les compare à ce qu'il a sous les yeux.

Empreinte des octets
:   Le SHA-256 du fichier PDF, à l'exception d'un emplacement réservé, de taille fixe, où le sceau et son code QR sont écrits après coup.

::: note [Historique]
Cette spécification a été revue quatre fois par des relecteurs chargés de la casser.

- **La première revue** a montré que l'empreinte du **texte** extrait laissait passer des faux visibles : on hache depuis les **octets**.
- **La deuxième** n'a pas réussi à forger un fichier scellé, mais a trouvé des failles autour : un journal qui enregistrait des identifiants et non des contenus, une page de vérification sur l'origine de l'éditeur, des sous-domaines et suffixes trompeurs, un rendu qui chargeait des ressources distantes au scellement.
- **La troisième** non plus, mais elle a montré que la vérification de l'emplacement **par décodage** du dessin laissait le faussaire dessiner, dans un fichier qui obtient « Fichier vérifié », un autre code que celui du sceau. Elle a aussi montré que l'endossement des clés ne protégeait pas d'une reprise du domaine, qu'un code de paiement vectoriel échappait au contrôle du PDF, et que l'alphabet des champs admettait des lettres invisibles.

- **La quatrième** n'a pas trouvé de moyen de modifier un fichier scellé. Elle a montré qu'un modèle compromis pouvait dessiner, sous le sceau, un code de paiement privé de ses carrés de repérage, que le sceau complétait une fois écrit ; que les délégations désignaient des clés par leur nom au lieu de les lier ; et que l'IBAN n'était protégé que s'il figurait dans le champ prévu.

La quatrième version a remplacé le décodage par une **comparaison exacte** et l'endossement seul par les **clés retenues par l'appareil**. Celle-ci fait dessiner le sceau par markpage dans un état graphique neuf et **contrôle le rendu final**, après le scellement ; elle lie les clés par leur valeur et non par leur nom ; elle traite l'IBAN comme une propriété du document entier.
:::

# Le principe

```mermaid
sequenceDiagram
  participant E as Émetteur (trésorier)
  participant D as Domaine de l'émetteur
  participant R as Destinataire
  participant V as v.markpage.org
  E->>D: publie la clé publique et ses IBAN (une fois)
  E->>E: rend le PDF hors ligne, le contrôle, relit les champs, hache, signe, écrit le sceau
  E->>R: envoie le PDF (ou le papier)
  R->>V: dépose le PDF (ou scanne le papier depuis la page)
  V->>D: lit la clé publique
  V->>R: fichier vérifié : émis par assa-azekka.fr, facture 2026-042, 340,00 €
```

Il y a **deux vérifications**, et la page de vérification ne les confond jamais :

```tsv
Vérification	Comment	Verdict	Ce qu'il couvre
du fichier	on dépose le PDF reçu sur v.markpage.org ; la page lit le sceau dans le fichier	« Fichier vérifié »	tout le fichier, octet pour octet : texte, images, liens, mise en page, et le code QR dessiné
des champs	on scanne le code QR d'un document papier depuis la page v.markpage.org	« Champs vérifiés — le reste du document ne l'est pas »	le type et les champs seulement ; le destinataire les compare au papier
```

Un PDF reçu sur un téléphone se vérifie donc en le partageant vers v.markpage.org (ou en l'y déposant), pas en scannant l'écran avec le même téléphone. La vérification des champs est celle du papier.

La confiance repose sur le **domaine** : est authentique ce qui est signé par une clé que publie `assa-azekka.fr`. Ce que cela garantit, et ce que cela ne garantit pas encore, est dit à la section *Ce que la phase 1 garantit*.

# Ce qui est signé

```tsv
Élément	Contenu	Rôle
le type	une valeur d'une liste fermée : facture, devis, avoir, reçu fiscal, attestation, courrier, contrat, autre	une facture et un devis aux mêmes champs ne se confondent pas ; un faussaire ne peut pas écrire dans le type
les champs	de 1 à 6 triplets (étiquette, valeur, nature)	ce que le destinataire compare, y compris sur papier
l'identifiant	16 octets aléatoires, tirés au scellement	nomme ce sceau-là : registre, révocation, positions de la confirmation de l'IBAN
l'heure	l'heure du scellement, déclarée par l'émetteur	l'âge du document ; une heure déclarée, que seul le journal pourra garantir
l'empreinte	SHA-256 des octets du PDF, hors de l'emplacement réservé	le fichier entier
```

Le document déclare type et champs dans son front matter ; c'est le modèle qui les fixe, et le scelleur les fait relire avant de signer (section *Sceller*) :

```yaml
seal:
  type: facture
  fields:
    - [Facture, 2026-042, référence]
    - [Montant, "340,00 €", montant]
    - [Date, 2026-12-11, date]
    - [Client, M. Jean Dupont, texte]
    - [IBAN, FR76 3000 4000 0312 3456 7890 143, iban]
```

**La nature d'un champ** fixe son alphabet, sa syntaxe et son affichage. Une valeur qui ne respecte pas sa nature est refusée, au scellement comme à la vérification.

```tsv
Nature	Valeur admise	Affichage
iban	lettres majuscules et chiffres ASCII par groupes de quatre séparés d'une espace ; 15 à 34 caractères hors espaces ; clé de contrôle ISO 13616 (modulo 97) exacte ; au plus un champ de cette nature	masqué jusqu'à la confirmation active (section Vérifier)
montant	chiffres ASCII, les milliers séparés par une espace, une virgule décimale suivie de deux chiffres au plus, puis une espace et « € » ou un code ISO 4217 de trois lettres	tel quel
date	AAAA-MM-JJ, une date du calendrier grégorien	en toutes lettres : « 11 décembre 2026 »
référence	lettres et chiffres ASCII, espace, et « - / . _ »	tel quel
texte	lettres (catégories Unicode L et M, après NFC), chiffres ASCII, l'espace U+0020, et « . , ; : ! ? ' ’ « » ( ) / - – € % + & @ # »	tel quel, isolé dans son sens d'écriture
```

**Les règles communes**, comptées en points de code. Les textes doivent être **déjà** en forme NFC : une valeur qui ne l'est pas est refusée, et rien n'est normalisé à la vérification ; le type et les natures se comparent octet pour octet aux valeurs de la liste.

- l'étiquette suit les règles de `texte`, de 1 à 16 points de code ; la valeur a de 1 à 40 points de code ;
- pas d'espace en tête ni en fin, pas deux espaces de suite ;
- les points de code ignorables par défaut (*Default_Ignorable_Code_Point*, dont les « lettres de remplissage » coréennes U+115F, U+1160, U+3164, U+FFA0) sont refusés, comme les caractères de contrôle, de mise en forme ou de sens d'écriture ;
- un `texte` qui mêle plusieurs écritures doit satisfaire le profil « très restrictif » d'UTS #39 : on écrit « Müller » ou « Дмитрий », pas « Pаypal » avec un а cyrillique ;
- aucune valeur ni aucune étiquette ne contient une suite qui ressemble à un nom de domaine : des lettres, chiffres ou tirets, un point, puis deux lettres ou plus (`assa-azekka.fr`, `v.markpage.org`) ;
- **un IBAN n'apparaît que dans le champ `iban`** : aucune autre valeur ni aucune étiquette ne contient deux lettres, deux chiffres puis 11 à 30 lettres ou chiffres (espaces ignorées) dont la clé modulo 97 est exacte. Sans cette règle, un modèle compromis mettrait l'IBAN du faussaire dans un champ `référence` étiqueté « IBAN », et toutes les défenses propres au champ `iban` tomberaient.

La version Unicode qui définit ces catégories est celle du format : Unicode 15.1 pour la version 1. Un faussaire ne peut donc écrire dans un champ ni un caractère invisible, ni un chiffre d'une autre écriture dans un IBAN ou un montant, ni un faux bandeau « Vérifié : émis par assa-azekka.fr », ni « Payez sur FR76… » dans le nom d'un client.

**Une facture ou un devis sans IBAN scellé.** Un document de type `facture` ou `devis` sans champ `iban` est vérifiable, mais la page ajoute une mention orange : « aucun IBAN n'est scellé dans ce document : ne payez par virement qu'à un IBAN que l'émetteur vous a confirmé par un autre moyen ».

Règle pour les modèles : **mettre dans les champs ce qu'on falsifie**. Pour une facture ou un devis, le numéro, le montant et l'IBAN ; pour un reçu fiscal, le donateur, le montant, l'année et l'article du CGI ; pour une attestation, la personne et l'objet.

**La taille** : le payload encodé (section *Le format*) a au plus 400 octets, ce qui borne le code QR à la version 18 au niveau de correction M (89 modules de côté). Six champs de 40 caractères accentués et un long domaine peuvent dépasser cette borne : le scelleur le dit, et le modèle raccourcit ses champs.

# L'empreinte des octets

Le sceau fait partie du PDF ; l'empreinte ne peut donc pas porter sur tout le fichier. Comme pour une signature PAdES, on réserve dans le fichier un **emplacement** de taille fixe, exclu de l'empreinte, que le sceau vient remplir après la signature.

```text
 0                       a                          b                   n
 |    octets hachés      |  emplacement (L octets)   |   octets hachés   |
 | …/MarkpageSeal [0 0000001234 0000066770 0000003310]… stream … endstream …%%EOF
```

## L'objet du sceau

L'emplacement est le contenu d'un objet graphique (*Form XObject*), objet direct du fichier (pas dans un flux d'objets), non compressé, de longueur L = 65 536 octets. Son dictionnaire, haché, s'écrit exactement ainsi, d'un seul tenant, et se termine juste avant l'emplacement :

```text
<< /Type /XObject /Subtype /Form /BBox [0 0 W W] /Matrix [s 0 0 s x y] /Length 65536 /MarkpageSeal [0 AAAAAAAAAA BBBBBBBBBB RRRRRRRRRR] >>
stream
```

Le dictionnaire tient sur une ligne, suivie de `stream` et d'un octet 0x0A (`nl`) chacun : l'emplacement commence juste après. Les espaces sont uniques ; `W` est un entier écrit sans zéro de tête ; `s`, `x` et `y` sont des nombres décimaux positifs (chiffres, et au plus un point suivi de chiffres).

Les règles :

- **le marqueur** `/MarkpageSeal [0 A B R]` donne $a$, $b$ et $n - b$, chacun en décimal sur exactement dix chiffres, complété de zéros à gauche ;
- les octets `/MarkpageSeal` n'apparaissent **nulle part ailleurs** dans le fichier : le scelleur refuse un document qui les contiendrait (un lien vers une page de ce nom, par exemple), en le disant ;
- **la boîte** `/BBox` vaut `[0 0 W W]` avec $W = S + 8$, où $S = 17 + 4V$ est le côté du code QR de version $V$ : le code et sa zone de silence de 4 modules, rien d'autre ;
- **la matrice** `/Matrix` est une homothétie de rapport $s > 0$ suivie d'une translation, sans rotation ni miroir ;
- le dictionnaire n'a pas d'autre clé, en particulier ni `/Filter` ni `/Resources`.

## Le contenu de l'emplacement

Le contenu de l'emplacement est **entièrement déterminé** par trois données : l'adresse du sceau $u$, la version $V$ du code QR et son masque $M$. Il peint d'abord la boîte en blanc, puis les modules noirs :

```text
% markpage-seal V M https://v.markpage.org/#DATA…
1 g
0 0 W W re
f
0 g
x y w 1 re
x y w 1 re
…
f
(des espaces jusqu'à L octets)
```

Chaque ligne se termine par l'octet 0x0A, les espaces sont uniques. `W` est le côté de la boîte, $17 + 4V + 8$. `V` est un entier de 1 à 18, `M` un chiffre de 0 à 7, et l'adresse suit la grammaire `sealUrl` (section *Le format*) ; tous les entiers s'écrivent sans zéro de tête.

**Le dessin canonique.** On encode $u$ en code QR de version $V$, niveau de correction M, masque $M$, en deux segments : le préfixe `https://v.markpage.org/#` en mode octet, `data` en mode alphanumérique. On obtient une matrice carrée de côté $S$. On la parcourt ligne par ligne, du haut vers le bas, puis de gauche à droite. Chaque suite maximale de modules noirs de la ligne $r$, des colonnes $c$ à $c + w - 1$, donne la ligne `x y w 1 re` avec $x = 4 + c$ et $y = 4 + S - 1 - r$. L'origine est le coin inférieur gauche de la zone de silence, l'unité le module. Les entiers sont écrits sans zéro de tête. Viennent ensuite `f`, puis des espaces jusqu'à L octets.

**On compare, on ne décode pas.** Le vérificateur ne lit pas le dessin. Il prend $V$, $M$ et $u$ dans la première ligne, régénère l'emplacement et exige qu'il soit **identique, octet pour octet**, à celui du fichier. Un faussaire peut récrire l'emplacement avec un autre des huit masques : il obtient un autre dessin du **même** $u$, qui ne change rien à ce qu'on vérifie.

**Un encodage normatif.** L'encodage suit ISO/IEC 18004 avec exactement deux segments, dans cet ordre, sans ECI ni FNC1 ; indicateurs de mode et de nombre de caractères de la norme pour la version ; terminateur de quatre bits nuls au plus, complément à l'octet par des zéros, puis octets de remplissage `0xEC` et `0x11` en alternance. Ainsi fixé, l'encodage est déterministe : trois bibliothèques indépendantes (`qrcodegen` de Nayuki, `qrcode` pour Python, `qrcode` pour Node) ont produit des matrices identiques sur 774 cas, y compris près de la capacité de chaque version. Ce qui variait entre elles, à la deuxième revue, était le choix du masque, que l'emplacement écrit désormais en clair. Le scelleur choisit le masque comme le veut la norme ; le vérificateur ne fait que le relire.

**L'emplacement tient toujours.** À la version 18, une ligne `x y w 1 re` a au plus 14 octets ; une rangée de 89 modules a au plus 45 suites noires ; l'en-tête a moins de 1 000 octets. Le pire cas fait donc moins de 45 × 89 × 14 + 1 000 = 57 070 octets. En pratique, sur des payloads de 400 octets, on a mesuré jusqu'à 27 084 octets.

```algorithm "Vérifier l'emplacement d'un PDF"
Input: les octets P du fichier
Output: l'adresse u du sceau, ou un refus
if les octets /MarkpageSeal n'apparaissent pas exactement une fois dans P then « pas un PDF scellé par markpage » end
lire le dictionnaire qui les contient ; if il ne suit pas exactement ce gabarit, ou si l'emplacement ne commence pas en a then « objet du sceau invalide » end
(a, b, r) ← les trois nombres du marqueur ; if b − a ≠ L or b + r ≠ |P| then « fichier modifié après le scellement » end
lire la première ligne de P[a, b) : V, M, u ; if échec, V ∉ [1, 18] or M ∉ [0, 7] then « emplacement invalide » end
if W ≠ 17 + 4V + 8 then « objet du sceau invalide » end
if P[a, b) ≠ emplacement(u, V, M) then « le code dessiné n'est pas celui du sceau » end
return u
```

**L'empreinte** est $h = \mathrm{SHA256}(P[0, a) \parallel P[b, n))$ ; elle est dans le payload, que porte $u$.

Ce que cela donne :

- **Le fichier est lié tout entier** : texte, polices et leurs tables de correspondance, positions des glyphes, couleurs, images, liens, pièces jointes, formulaires. Un octet changé, une annotation ajoutée, une mise à jour incrémentale (qui allonge le fichier), un réenregistrement : la vérification échoue. Les deuxième et troisième revues l'ont éprouvé sur des implémentations d'essai, sans le mettre en défaut.
- **L'emplacement est lié au sceau.** Le dictionnaire haché fixe l'endroit, la taille et le cadre du dessin ; l'emplacement ne peut contenir qu'un des huit dessins de $u$. Un faussaire ne peut pas y ajouter un second code, ni dessiner « PAYÉ » dans les modules en comptant sur la correction d'erreurs, ni recoller le sceau d'un autre document : son adresse ne correspondrait plus à l'empreinte et à la signature.
- **La façon dont la page dessine le sceau** est hachée, mais le vérificateur ne la lit pas : elle est garantie au scellement (ci-dessous).
- **La vérification ne lit pas le PDF** : elle cherche une chaîne, analyse un dictionnaire d'une ligne, régénère un texte et calcule un SHA-256. Pas d'interprète PDF ni de lecteur de codes QR exposés à un fichier piégé.
- **Le fichier scellé est l'archive.** Un nouveau rendu du même `.md` ne donne pas les mêmes octets ; on vérifie toujours le fichier envoyé.

## Comment la page dessine le sceau

Ce que l'on voit du sceau ne dépend pas que de l'emplacement : le masquage (*clip*), la transformation, la transparence, le mode de fusion et le masque doux hérités de la page s'appliquent à l'objet du sceau, et ce qui est peint **sous** lui transparaît par ses modules blancs s'ils ne sont pas peints. La quatrième revue l'a montré : une page qui ne laisse voir du sceau que ses trois carrés de repérage, au-dessus d'un code de paiement dessiné sans eux, donne une fois scellée un code de paiement complet.

Le rendu de la page n'est donc jamais laissé au modèle. **markpage écrit lui-même l'appel du sceau** :

- le contenu de la page produit par le rendu est encadré par `q` et `Q`, et le scelleur vérifie que ses `q` et ses `Q` s'équilibrent sans jamais descendre sous zéro : on revient ainsi à l'état graphique initial de la page ;
- puis vient, en dernier et seul, le flux `q s 0 0 s x y cm /MPSeal Do Q`, avec la position et la taille du bloc `seal` ; rien n'est dessiné après ;
- l'objet du sceau est nommé `/MPSeal` dans les ressources de la page, qui ne contiennent ni état graphique étendu ni motif à son nom ;
- l'emplacement peint sa boîte en blanc avant les modules noirs : rien de ce qui est dessous ne transparaît.

Le vérificateur, qui ne lit pas le PDF, ne contrôle pas ces règles : elles sont garanties par le scelleur, qui **rend le fichier final** et le contrôle (section *Sceller*). Un scelleur malveillant, ou un poste compromis, échappe à ce contrôle comme il échapperait à tout autre : c'est une limite de la phase 1.

# Ce que les revues ont fait abandonner

**L'empreinte du texte.** La première version hachait le texte extrait du PDF, normalisé, pour qu'on vérifie avec `pdftotext`. Mais ce qu'un PDF **montre** (des glyphes à des positions) et ce qu'on en **extrait** (le texte Unicode associé) sont deux couches indépendantes. La première revue a produit, avec l'empreinte du texte de l'original :

- « Règlement à 90 jours » affiché pour « 30 » extrait (table de correspondance truquée) ;
- « TVA applicable » (le mot « non » en blanc) ;
- « ‐240,00 € » lu comme un montant négatif (un trait que la normalisation supprimait) ;
- un reçu fiscal dont la case cochée passe de l'article 200 à l'article 238 bis (glyphes déplacés) ;
- une annotation qui change l'IBAN.

Et des documents honnêtes échouaient selon l'extracteur (un nom en arabe, un emoji).

**Le décodage du dessin.** La version précédente vérifiait l'emplacement en reconstituant la grille des rectangles et en la décodant. La troisième revue a réécrit l'emplacement d'un vrai PDF scellé, à longueur égale :

- un code d'hameçonnage (`markpaqe.org`) occupe la boîte visible ;
- le vrai code est dessiné au-dessus de la boîte, où le lecteur PDF le coupe ;
- l'empreinte reste la même et un vérificateur fondé sur jsQR conclut « emplacement correct » ;
- Poppler n'affiche que le faux code, et c'est lui que lit un téléphone.

Les décodeurs ne s'accordaient pas non plus : sur la même grille, l'un rendait le vrai code, l'autre le faux. La correction d'erreurs laissait écrire « PAYÉ » dans les modules sans changer le contenu décodé. Un décodeur a plusieurs lectures possibles d'un dessin ; une comparaison exacte n'en a qu'une.

**Le contrôle des pixels avant le scellement.** La quatrième version cherchait les codes 2D dans le rendu **avant** d'écrire le sceau. Un code de paiement dessiné sans ses carrés de repérage n'y est pas un code : aucun décodeur ne le voit. Une fois le sceau écrit, ses carrés complètent le code du faussaire. La quatrième revue l'a fait : avant le scellement, zxing, OpenCV et jsQR ne trouvent rien ; après, tous trois lisent `BCD…FR7617748019490000000000077…EUR340.00`, et l'emplacement est correct. On contrôle désormais le rendu **final**.

# Le format

## L'adresse et le payload

Le code QR porte une adresse, pour qu'un appareil photo mène à la page de vérification ; les données sont dans le **fragment**, que le navigateur n'envoie pas au serveur.

```ebnf
sealUrl = "https://v.markpage.org/#", data ;
data = base32 ;
```

`data` est l'encodage base32 (RFC 4648, alphabet `A–Z` et `2–7`, majuscules, sans remplissage, forme canonique) du payload suivi de sa signature Ed25519 (64 octets). Le payload est une table CBOR (RFC 8949) à clés entières, en encodage déterministe (section 4.2.1), de 400 octets au plus :

```tsv
Clé	Nom	Type	Contenu
1	v	entier	version du format : 1
2	iss	texte	domaine de l'émetteur (section Le domaine)
3	kid	texte	identifiant de la clé, 1 à 16 caractères a–z, 0–9, -
4	id	octets	identifiant du sceau, 16 octets aléatoires
5	t	entier	heure du scellement, secondes depuis 1970 (UTC), de 0 à 2^40
6	type	texte	type du document, dans la liste fermée
7	f	tableau	1 à 6 triplets [étiquette, valeur, nature]
8	h	octets	empreinte des octets du PDF, 32 octets
```

**Règles d'analyse**, identiques pour toute implémentation :

- base32 canonique ; CBOR déterministe, et refusé s'il ne l'est pas ; exactement ces huit clés ; aucune donnée après la signature ; types, longueurs, natures et caractères vérifiés avant tout affichage ;
- un sceau dont `t` dépasse de plus de 24 heures l'heure du vérificateur est refusé ;
- **Ed25519** selon la RFC 8032, vérification sans cofacteur ($[S]B = R + [k]A$). `S` doit être inférieur à l'ordre du groupe, `A` et `R` doivent être des encodages canoniques, et ni `A` ni `R` ne doit être d'ordre faible. C'est la règle de `crypto_sign_verify_detached` de libsodium ; ce n'est pas celle de WebCrypto ni, par défaut, celle de la bibliothèque noble, que la page ne peut donc pas employer telles quelles. La version 1 est Ed25519 et SHA-256, rien d'autre ;
- un sceau mal formé est refusé en entier, sans affichage partiel.

**Lire un code scanné** : le contenu du code doit être exactement `https://v.markpage.org/#` suivi de caractères base32 et de rien d'autre ; sinon il est refusé, sans être suivi.

Un **jeu de vecteurs de test** accompagne l'implémentation de référence ; toute autre implémentation doit le passer. Il contient :

- des clés, des payloads, des `data` ;
- des matrices de codes QR et des emplacements pour chaque version et chaque masque ;
- des PDF scellés ;
- des fichiers de clés ;
- autant de cas à refuser.

## Le domaine

```ebnf
iss = label, { ".", label } ;
label = alnum, [ { alnum | "-" }, alnum ] ;
```

`alnum` est une lettre minuscule ASCII ou un chiffre. En outre :

- **pas d'adresse IP ni de nom interne** : la dernière étiquette n'est pas numérique, et le suffixe public de `iss` figure dans la *Public Suffix List* (section ICANN ou section privée). Cette liste est livrée avec le vérificateur, dans une version datée que nomment les vecteurs de test. `.local`, `.lan`, `.internal`, `.home.arpa` et leurs pareils sont refusés ;
- un nom internationalisé s'écrit sous sa forme ASCII (`xn--…`) et s'affiche ainsi, avec un avertissement ;
- **un sous-domaine doit être délégué**. Si `iss` n'est pas son propre domaine enregistrable (au sens de cette liste, section privée comprise : `assa-azekka.github.io` l'est, `factures.assa-azekka.fr` ne l'est pas), le vérificateur lit aussi le fichier de clés du domaine enregistrable, qui doit nommer `iss` dans `delegates` **avec la valeur des clés** qu'il peut employer. Une entrée DNS oubliée qui pointe vers un hébergement repris ne suffit donc pas à sceller au nom de l'association : le repreneur peut publier une clé sous le même nom, pas sous la même valeur.

**Lire la clé** : `GET https://<iss>/.well-known/markpage-seal.json`.

- **Les en-têtes.** Chaque réponse, redirections comprises, porte l'en-tête `Access-Control-Allow-Origin: *` ; sans lui, le navigateur ne lit pas la réponse. Chaque saut est en `https` : une redirection vers `http` est refusée.
- **Les redirections** sont suivies. L'adresse finale doit rester dans le domaine enregistrable de `iss` (de `assa-azekka.fr` vers `www.assa-azekka.fr`), et le fichier atteint a alors `issuer` égal à `iss`. Sinon, le fichier atteint doit avoir une entrée `aliases` pour `iss` (section *La clé publiée*), et ce sont les clés de cette entrée qui servent. Dans tout autre cas, la clé est refusée.
- **La vérification de l'hébergement.** `markpage seal check-host <domaine>` applique ces règles, en-têtes compris, comme le fera la page de vérification.

Une note d'hébergement accompagne la spécification : GitHub Pages (le dossier `.well-known` est ignoré par Jekyll sans `include`), Netlify, un hébergement mutualisé.

## La clé publiée

```json
{
  "format": "markpage-seal-keys",
  "version": 1,
  "issuer": "assa-azekka.fr",
  "name": "Association ASSA-AZEKKA",
  "aliases": [
    { "domain": "assa-azekka.github.io",
      "keys": [ { "kid": "2024-1", "alg": "Ed25519", "x": "…",
                  "from": "2024-03-01T00:00:00Z", "until": "2025-01-14T23:59:59Z" } ] }
  ],
  "delegates": [
    { "domain": "factures.assa-azekka.fr", "keys": [ { "kid": "2026-f1", "x": "…" } ],
      "from": "2026-06-01T00:00:00Z" }
  ],
  "ibans": ["FR76 3000 4000 0312 3456 7890 143"],
  "keys": [
    { "kid": "2026-1", "alg": "Ed25519", "x": "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo",
      "from": "2026-12-01T00:00:00Z", "endorsed": { "by": "2025-1", "sig": "…" } },
    { "kid": "2025-1", "alg": "Ed25519", "x": "…",
      "from": "2025-01-15T00:00:00Z", "until": "2026-11-30T23:59:59Z" }
  ],
  "revoked": [
    { "id": "kTq0yZ3nH5u8bQ1xV2wE4g", "since": "2026-12-20T10:00:00Z", "status": "annulé" }
  ]
}
```

**L'analyse est stricte, mais ouverte à l'avenir.** Un fichier dont la syntaxe JSON est fausse, dont une clé JSON est en double, dont deux entrées de `keys` (ou d'une même entrée d'`aliases`) ont le même `kid`, ou dont un membre connu est mal formé, est **refusé en entier** : « fichier de clés invalide ». En revanche, pour qu'un émetteur puisse ajouter un jour une clé d'un autre algorithme sans rendre invérifiables ses anciens documents :

- un membre inconnu est ignoré ;
- une clé dont l'`alg` est inconnu est ignorée ;
- une révocation dont le `status` est inconnu vaut révocation : verdict rouge, « document révoqué par l'émetteur (statut inconnu de ce vérificateur) ».

- `issuer` est le domaine du fichier. `name` a au plus 64 caractères, sous les règles de `texte`, y compris celle des noms de domaine : un émetteur ressemblant ne peut pas s'appeler « assa-azekka.fr ». Il s'affiche comme ce que l'émetteur dit de lui-même.
- `from` et `until` sont des instants UTC de la forme exacte `AAAA-MM-JJTHH:MM:SSZ` ; l'intervalle est fermé, et `until` n'est pas antérieur à `from`.
- **Une clé n'est jamais retirée du fichier** : on lui donne un `until`. Retirer une clé rendrait invérifiables tous les documents qu'elle a scellés.
- **L'endossement** : `endorsed.sig` est la signature, par la clé `by`, du tableau CBOR déterministe `["markpage-seal-endorse-v1", issuer, kid, x, from]` de la nouvelle clé, où `issuer` et `kid` sont des textes, `x` les 32 octets de la clé (chaîne d'octets) et `from` un entier, en secondes depuis 1970. Une clé portant `compromised_since` n'endosse rien. L'endossement ne prouve rien à qui ne connaît pas déjà la clé `by` : un repreneur du domaine peut publier un faux prédécesseur qui endosse sa propre clé. Il ne sert qu'aux appareils qui ont **retenu** la clé `by` (section *Vérifier*), et au journal en phase 2.
- `compromised_since`, sur une clé, déclare qu'elle a été volée à cette date. L'heure d'un sceau est déclarée par le signataire, si bien qu'aucune date ne sépare les sceaux honnêtes de ceux du voleur : **en phase 1, tous les sceaux d'une clé compromise sont refusés**. C'est pourtant la seule déclaration honnête après un vol ; donner seulement un `until` laisserait le voleur antidater. Le journal permettra de sauver les sceaux antérieurs (phase 2).
- **Une délégation** nomme le sous-domaine, les clés qu'il peut employer, chacune par son `kid` **et sa valeur `x`**, et sa période. La clé que le sous-domaine publie dans son propre fichier doit avoir la même valeur. Une délégation ne se retire pas : on lui donne un `until`.
- **Un alias** nomme un ancien domaine de l'émetteur et reprend ses clés, avec leurs `kid`, leurs valeurs et leurs périodes. Ces clés sont propres à l'alias : un `kid` « 2026-1 » de l'ancien domaine ne se confond pas avec celui du nouveau. L'alias ne sert que si l'ancien domaine **redirige** vers le nouveau (section *Dix ans de conservation*).
- `ibans` (facultatif) : les IBAN de l'émetteur, sous la forme de la nature `iban`. S'il est présent, un champ `iban` qui n'y figure pas donne un verdict rouge : « cet IBAN n'est pas déclaré par l'émetteur ». C'est, avec la règle « un IBAN n'apparaît que dans le champ `iban` », la parade au modèle compromis qui change l'IBAN (section *Sceller*). Un IBAN figure sur chaque facture : le publier n'expose rien de plus.
- **Révocation par identifiant** : `id` en base64url sans remplissage, comparé **après décodage**.
  - `status` vaut `annulé` ou `remplacé` (le document ne vaut plus), ou `payé` (une facture déjà réglée : contre la relance frauduleuse d'une vraie facture).
  - Une révocation vaut dès sa publication ; `since` est la date que la page affiche.
  - Publier `payé` est un choix de l'émetteur, qui révèle qu'une facture a été payée à quiconque en a une copie.

## Le registre

L'émetteur tient la liste de ce qu'il a scellé : `seals.jsonl`, une ligne par sceau (identifiant, heure, type, champs, empreinte), dans le dépôt **privé** de ses documents, à côté de chaque PDF scellé. Il contient des noms et des IBAN : il ne se publie pas.

# Sceller

**Dans le document.** Le modèle déclare le type et les champs (`seal:`) et réserve la place du code par un bloc `seal`, à côté de la signature ou en bas de la dernière page ; le bloc écrit la légende : « Vérifier ce document : v.markpage.org — émetteur assa-azekka.fr ».

````markdown
```seal
```
````

**Un rendu hors ligne.** Un rendu qui charge des ressources au moment de sceller fait signer ce que sert un serveur tiers, et non ce que le trésorier a relu. Au scellement, toute requête réseau est donc interdite :

- les images sont des fichiers locaux ;
- les polices viennent du cache local, rempli à l'avance et vérifié par empreinte ;
- le style et les modèles d'un magasin sont ceux du commit figé par le document.

Une requête qui sortirait de ce cadre interrompt le scellement.

**Une structure contrôlée.** Avant de hacher, le scelleur vérifie la structure du PDF :

- ni JavaScript, ni action d'ouverture, ni pièce jointe, ni contenu optionnel, ni formulaire ;
- pas d'annotation autre que des liens, et ces liens sans apparence propre (`/AP`) ni bordure ;
- l'appel du sceau écrit par markpage, seul et en dernier, après un contenu de page aux `q` et `Q` équilibrés (section *Comment la page dessine le sceau*).

**Des champs relus.** Le modèle fixe les champs, et un modèle compromis (un jeton d'écriture volé sur le dépôt de modèles) peut changer l'IBAN à la fois dans le texte et dans `seal:`, ou le sortir du champ `iban`. Le scelleur affiche donc le type et les champs, et demande de les confirmer avant de signer. Un IBAN absent du registre et de `ibans` est signalé : « cet IBAN n'a jamais été scellé ».

**Le rendu final contrôlé.** Une fois le sceau écrit, le scelleur **rend chaque page du fichier final** en image et refuse le fichier, sans le livrer, si l'une de ces conditions manque :

- le seul code 2D trouvé (QR, DataMatrix, Aztec, PDF417, dessiné en image ou en tracés) est le sceau, et il se lit $u$. Seule exception, un code de paiement SEPA (EPC), admis si son IBAN est celui du champ `iban` et son montant celui du premier champ `montant` ;
- la boîte du sceau, réduite en noir et blanc, est identique **module pour module** à la matrice attendue, zone de silence comprise ;
- tout IBAN lisible dans le texte du rendu, celui que donne l'extraction de texte comme celui que donne une reconnaissance de caractères sur l'image, est celui du champ `iban`.

Le contrôle avant scellement ne suffit pas : un code dessiné sans ses carrés de repérage n'y est pas visible, et le sceau les lui donne (section *Ce que les revues ont fait abandonner*).

```algorithm "Sceller un document"
Input: la source m, la clé privée k (identifiant kid), le domaine iss
Output: le PDF scellé
(type, f) ← le type et les champs de seal ; vérifier natures, alphabets et bornes
id ← 16 octets aléatoires ; t ← maintenant
ℓ ← la longueur de CBOR{v: 1, iss, kid, id, t, type, f, h} pour un h quelconque de 32 octets ; if ℓ > 400 then refuser end
V ← la plus petite version, au niveau M, qui contient une adresse de ℓ + 64 octets encodés
P ← rendre m hors ligne, avec l'objet du sceau, sa boîte [0 0 S+8 S+8] et un emplacement de L espaces ; contrôler la structure de P
contrôler l'appel du sceau et l'équilibre des q et Q ; afficher type et champs, signaler un IBAN nouveau ; if non confirmé then refuser end
if les octets /MarkpageSeal apparaissent ailleurs que dans le marqueur then refuser end
écrire le marqueur [0 a b n−b]
h ← SHA256(P[0, a) ‖ P[b, n)) ; p ← CBOR{v: 1, iss, kid, id, t, type, f, h}
s ← Ed25519.sign(k, p) ; u ← "https://v.markpage.org/#" ‖ base32(p ‖ s)
M ← le masque que choisit la norme pour u en version V
P[a, b) ← emplacement(u, V, M)
vérifier P comme le ferait le vérificateur
rendre chaque page de P ; if un code 2D autre que u ou un EPC concordant, une boîte différente de la matrice, ou un IBAN étranger then refuser end
ajouter (id, t, type, f, h) au registre
return P
```

La boîte dépend de la version, et la boîte est hachée. Mais la longueur du payload ne dépend pas de la valeur de l'empreinte (32 octets) ni de celle de la signature (64 octets) : on la connaît avant de rendre, donc la version aussi. Le masque, lui, dépend du contenu de l'adresse ; il est écrit dans l'emplacement, qui n'est pas haché.

**Les commandes**, en phase 1 :

`markpage seal keygen --issuer assa-azekka.fr`
:   crée la paire de clés : la clé privée chiffrée (ci-dessous) et le fichier `markpage-seal.json` à publier. Avec `--endorse <ancienne clé>`, il endosse la nouvelle clé.

`markpage pdf facture-2026-042.md --seal assa --register seals.jsonl`
:   demande la phrase de passe, rend hors ligne, contrôle, fait relire les champs, hache, signe, écrit le sceau, vérifie le résultat, et ajoute la ligne au registre.

`markpage seal verify <fichier.pdf>`
:   applique la vérification du fichier, comme la page de vérification. Avec `--offline` et un fichier de clés local, il travaille sans réseau, en le disant (« révocations non vérifiées »).

`markpage seal check-host <domaine>`
:   vérifie que le fichier de clés est lisible depuis la page : en-têtes, redirections, analyse stricte.

**La garde de la clé.**

- **Le chiffrement.** La clé privée est chiffrée par une phrase de passe avec scrypt (N = 2^17, r = 8, p = 1) et AES-256-GCM, dans un format propre et documenté. La mémoire autorisée doit être fixée explicitement : `crypto.scrypt` de Node refuse ces paramètres avec la limite par défaut. Le chiffrement PKCS#8 par défaut de Node (PBKDF2, 2 048 itérations) ne suffit pas : une phrase de passe ordinaire se casse vite si le fichier fuit.
- **La phrase de passe.** `keygen` propose une phrase de six mots tirés au hasard et refuse une phrase dont la force estimée est inférieure à 60 bits. Le CLI ne lit la phrase de passe qu'au terminal, jamais dans une variable d'environnement, un argument ou l'entrée standard redirigée : un agent ou un script ne scelle pas à la place du trésorier.
- **Le rangement.** La clé ne vit que dans `~/.config/markpage/keys/` (dossier en mode 0700, fichier en mode 0600) ; `--seal assa` la désigne par son nom. Le CLI refuse ce dossier s'il est dans un dépôt Git ou un dossier synchronisé connu (Dropbox, iCloud Drive, OneDrive, Google Drive). Un dépôt de fichiers de configuration dont le répertoire Git est ailleurs ne se détecte pas toujours : la documentation le dit.
- Elle n'est jamais dans le magasin de styles, ni dans un navigateur, en phase 1.

# Vérifier

## Une origine dédiée

La page de vérification est servie depuis **sa propre origine**, `v.markpage.org`, et non depuis markpage.org. L'éditeur ouvre des documents venus de liens et rend du Mermaid et du MathJax ; une faille de script dans l'éditeur ne doit pas pouvoir toucher la vérification (empoisonner les clés retenues, scripter la page).

La page est hébergée là où l'on peut poser de vrais en-têtes HTTP, ce que GitHub Pages ne permet pas :

- une politique de sécurité de contenu stricte, sans script tiers ni statistiques ;
- `frame-ancestors 'none'` ;
- aucun contenu d'utilisateur ;
- aucun stockage partagé avec markpage.org.

Chaque version de la page est publiée avec l'empreinte de ses fichiers, reproductible depuis les sources ; elle s'installe comme application web.

## Les deux parcours

**Le fichier d'abord.** On ouvre v.markpage.org et on y dépose le PDF (ou on l'y partage depuis le téléphone). Le fichier ne quitte pas l'appareil : un PDF partagé vers l'application installée arrive par une requête que son *service worker* traite sur place, et le serveur rejette une telle requête sans la lire. La page applique *Vérifier l'emplacement*, puis *Vérifier le sceau* avec l'adresse trouvée, puis compare l'empreinte. Verdict : **« Fichier vérifié »**.

**Le papier.** On ouvre v.markpage.org soi-même et on scanne le code avec la caméra, depuis la page. Le code doit avoir exactement la forme `sealUrl` ; un code qui mène ailleurs (`markpaqe.org`) est refusé, et la page le dit. Verdict : **« Champs vérifiés — le reste du document ne l'est pas »**.

**Arrivé par un lien.** Si la page s'ouvre avec un fragment (un appareil photo qui a suivi le code, ou un lien reçu), elle ne donne pas tout de suite le verdict des champs. Elle demande d'abord : « Avez-vous le fichier PDF ? Déposez-le ici. » Ce n'est que si l'on répond qu'on n'a que le papier qu'elle vérifie les champs. Si l'on dépose un fichier, son sceau doit être celui du lien ; sinon la page le dit : « le fichier déposé ne porte pas le sceau du lien ».

```algorithm "Vérifier le sceau"
Input: l'adresse u, et les octets P du fichier s'il a été déposé
Output: le verdict et ce qu'on affiche
(p, s) ← base32⁻¹(data de u), les 64 derniers octets étant s ; analyse stricte de p ; if échec then « sceau illisible » end
if iss viole les règles du domaine then « émetteur invalide » end
K ← lire le fichier de clés de iss, sous les règles de lecture et d'analyse ; if échec then « clé de l'émetteur introuvable » end
c ← la clé kid de K, ou de l'entrée aliases pour iss si K a été atteint par une telle redirection
if c manque or t ∉ [c.from, c.until] then « clé inconnue ou hors de sa période » end
if iss n'est pas enregistrable then lire le fichier du domaine enregistrable ; if (iss, kid, c.x) n'y est pas délégué pour t then « sous-domaine non délégué » end end
if c.compromised_since existe then « clé compromise : ce sceau ne peut pas être vérifié » end
if non Ed25519.verify(c.x, p, s) then « sceau falsifié » end
if P est donné and SHA256(P[0, a) ‖ P[b, |P|)) ≠ h then « fichier modifié après le scellement » end
if id ∈ K.revoked then le verdict du statut end
if K.ibans existe and le champ iban ∉ K.ibans then « IBAN non déclaré par l'émetteur » end
if type ∈ {facture, devis} and aucun champ iban then ajouter « aucun IBAN scellé » end
verdict ← « Fichier vérifié » if P est donné else « Champs vérifiés — le reste du document ne l'est pas »
if c.until existe then ajouter « clé retirée le … : l'heure de ce document ne peut pas être garantie » end
ajouter la mention des clés retenues (ci-dessous) ; retenir (iss, c.x)
```

Chaque ligne qui donne un verdict entre guillemets **termine** l'algorithme ; seules les lignes « ajouter » complètent le verdict.

**Les statuts** : `annulé` et `remplacé` donnent un verdict rouge, « ce document ne vaut plus » ; `payé` donne un verdict orange, « facture déjà réglée le … : ne la payez pas une seconde fois ».

**Un fichier modifié.** Le verdict « fichier modifié après le scellement » est rouge. Si le sceau qu'il porte est lui-même authentique, la page affiche aussi ses champs : « le sceau est authentique, mais le fichier n'est pas celui que l'émetteur a scellé ; comparez les champs, et redemandez le fichier original à l'émetteur ». Certaines passerelles de messagerie et certains lecteurs réenregistrent les PDF, et un document honnête peut ainsi arriver modifié. Un PDF sans marqueur ne reçoit pas d'explication rassurante : « ce fichier n'est pas un fichier scellé ; s'il porte un code, il a été réenregistré ou falsifié ; scannez le code imprimé pour vérifier au moins les champs ».

## Les clés retenues par l'appareil

La page **retient**, dans le stockage de son origine, les couples (domaine, **valeur** de la clé) qu'elle a vus ; un nom de clé ne suffit pas, puisque le repreneur d'un domaine peut réemployer « 2026-1 » avec une autre valeur. Au contact suivant :

```tsv
Situation	Mention
domaine jamais vérifié sur cet appareil	« première vérification de ce domaine sur cet appareil : ni le domaine ni sa clé ne sont encore connus »
clé déjà retenue pour ce domaine	aucune
clé nouvelle, dont l'endossement se vérifie avec la valeur d'une clé retenue pour ce même domaine	aucune ; la nouvelle clé est retenue
clé nouvelle, sans tel endossement	« nouvelle clé pour ce domaine depuis votre dernière vérification : si vous ne l'attendiez pas, contactez l'émetteur par un autre moyen » ; la clé est retenue avec sa date d'apparition, et la page rappelle pendant 30 jours « clé apparue le … sans endossement »
```

C'est la seule défense de la phase 1 contre la reprise d'un domaine, et elle ne joue qu'à partir de la deuxième vérification : un appareil qui découvre le domaine ne peut rien en savoir. La rétention est **un appoint, pas une garantie**. La page demande un stockage persistant (`navigator.storage.persist()`), mais les clés retenues disparaissent si l'on efface les données du site ; Safari efface de lui-même le stockage d'un site resté 7 jours sans visite ; l'application installée et le navigateur ont des stockages distincts. La page fonctionne alors comme au premier contact, et le dit.

## Ce que la page affiche, et dans quel ordre

1. le **verdict**, dans sa forme exacte : « Fichier vérifié » ou « Champs vérifiés — le reste du document ne l'est pas », avec ses mentions (clé retirée, première vérification, nouvelle clé, aucun IBAN scellé). Si le document a un champ `iban`, le verdict reste « … — IBAN à confirmer » tant que la confirmation n'est pas faite ;
2. le **domaine** de l'émetteur, en grand, **entier et sans mise en évidence partielle**. Une partie en gras ferait lire `assa-azekka.fr` dans `assa-azekka.fr.eu.org`. Un émetteur venu par un alias s'affiche « assa-azekka.github.io, devenu assa-azekka.fr » ;
3. le **type** et l'**âge** (« facture scellée il y a 3 jours, selon l'émetteur ») ;
4. les **champs**, dans un cadre qui dit qu'ils viennent de l'émetteur. Chacun est isolé dans son sens d'écriture (`<bdi>`), dans une police qui n'est pas celle des verdicts. Les montants et les références s'affichent tels quels, les dates en toutes lettres ;
5. le **nom** que l'émetteur se donne, présenté comme tel ;
6. pour un champ de nature `iban`, la **confirmation active**, décrite ci-dessous.

**La confirmation active de l'IBAN.** Comparer 27 caractères à l'œil sur un téléphone n'est pas fiable.

- **L'IBAN reste masqué** jusqu'à la confirmation (« FR76 •••• •••• •••• •••• •••• ••• ») : on ne peut pas recopier la réponse depuis la page.
- La page demande : « tapez les caractères 3, 7, 9 et 11 des douze derniers caractères de l'IBAN que vous lisez sur le document ». Les positions sont comptées sur l'IBAN écrit sans espaces ; la saisie est mise en majuscules.
- Les quatre positions se tirent dans les douze derniers caractères, ceux du numéro de compte et de sa clé ; un compte ouvert dans la même banque que l'émetteur partage les autres. Le tirage est calculé par $\mathrm{HMAC}(\text{secret de l'appareil}, id)$ : il est imprévisible pour un faussaire et reste le même à chaque rechargement, si bien que recharger la page ne fait pas tirer d'autres positions. Le passage du HMAC aux positions est local à la page et n'a pas besoin d'être normalisé.
- **Sans stockage** (navigation privée, stockage effacé), le secret ne dure pas : la page le dit, affiche l'IBAN en clair et demande de le comparer en entier.
- **Une réponse fausse** laisse une seconde tentative (une confusion entre O et 0, ou I et 1, n'est pas une fraude). Après deux échecs, le verdict est rouge, et l'appareil le garde pour ce sceau : « l'IBAN que vous lisez n'est pas celui que l'émetteur a scellé : ne payez pas ».
- **Une réponse juste** affiche l'IBAN en clair, et la page devient **la source du paiement** : elle montre l'IBAN à recopier et génère son propre code de paiement SEPA, avec la consigne « n'utilisez aucun autre code de paiement imprimé sur le document ». Un papier falsifié peut imprimer le vrai IBAN pour réussir la confirmation, et ajouter un code de paiement qui mène ailleurs : c'est ce code-là qu'il faut écarter.

# Ce que la phase 1 garantit, et ce qu'elle ne garantit pas

**Elle garantit**, si le verdict est « Fichier vérifié », que le détenteur d'une clé publiée par ce domaine a scellé exactement ce fichier, et, si son scelleur est intègre, que le code qu'on y voit est le sceau. Si le verdict est « Champs vérifiés », qu'il a scellé un document de ce type portant ces champs.

**Elle ne garantit pas**, et la page de vérification le dit quand cela s'applique :

```tsv
Limite	Ce qui se passe	Ce qui la réduit en phase 1	Ce qui la fermera
l'heure	l'heure d'un sceau est déclarée par l'émetteur : il peut antidater, par exemple un reçu fiscal sur l'année précédente	rien : l'âge affiché est « selon l'émetteur »	le journal (phase 2) : un horodatage tiers
une clé retirée	un ancien trésorier, ou un vieil ordinateur, garde la clé et scelle des documents datés de sa période	la mention « clé retirée : l'heure ne peut pas être garantie »	le journal : seuls les sceaux enregistrés avant le retrait
une clé volée	le voleur scelle et antidate	la phrase de passe et scrypt ; la clé déclarée compromise, dont tous les sceaux sont alors refusés	le journal : les sceaux enregistrés avant le vol restent valides
le domaine repris	site piraté, prestataire, domaine expiré racheté : le repreneur publie sa clé, et peut l'« endosser » par un faux prédécesseur	rien à la première vérification sur un appareil ; ensuite, la mention « nouvelle clé pour ce domaine »	le journal : l'historique du fichier de clés, à sens unique, et l'alerte à l'émetteur
le modèle compromis	un jeton d'écriture volé sur le dépôt de modèles change l'IBAN, le sort du champ iban, ou dessine un code de paiement	les champs relus avant de signer ; l'IBAN nouveau signalé ; un IBAN seulement dans le champ iban ; l'appel du sceau écrit par markpage ; le rendu final contrôlé ; la liste ibans du domaine	rien de plus : c'est la garde du dépôt de modèles
le poste du trésorier compromis	un logiciel malveillant modifie le scelleur, ou fait signer un autre fichier que celui qui a été relu	rien : le scelleur est la base de confiance	la phase 3 : une approbation portée sur un rendu montré par une origine dédiée
un domaine ressemblant	le faussaire publie sa clé sur assa-azekka-asso.fr, ou sur assa-azekka.netlify.app, gratuitement	le domaine affiché entier, sans mise en gras trompeuse ; la mention de première vérification, qu'un faussaire peut toutefois épuiser par un premier envoi anodin	rien : c'est au destinataire de connaître le vrai domaine
un faux vérificateur	le code mène à une imitation de v.markpage.org	vérifier en ouvrant v.markpage.org soi-même, ou depuis l'application installée	une application de vérification
le vérificateur lui-même	qui prendrait le contrôle de v.markpage.org, ou du domaine markpage.org au fil de dix ans, rendrait les verdicts de tous les codes	des versions de la page publiées avec leurs empreintes ; l'application installée ; markpage seal verify, indépendant de la page ; un format public, que tout vérificateur peut lire	des vérificateurs indépendants
le papier altéré	une ligne changée hors des champs, ou un code de paiement ajouté	le verdict « le reste du document ne l'est pas » ; des champs bien choisis ; la page comme source du paiement	rien : sans le fichier, seuls les champs sont vérifiables
```

Le sceau n'a pas de statut juridique propre : ce n'est pas un cachet électronique au sens d'eIDAS, mais une preuve technique qui s'ajoute au document.

# Dix ans de conservation

Une facture se garde dix ans ; son sceau doit rester vérifiable aussi longtemps. Ce qui pourrait le casser, et la règle qui l'évite :

```tsv
Ce qui casse	Règle
une clé retirée du fichier	une clé ne se retire jamais : on lui donne un until
une délégation retirée	une délégation ne se retire jamais : on lui donne un until
le changement de domaine (de assa-azekka.github.io vers assa-azekka.fr, que GitHub Pages fait par une redirection)	le nouveau fichier a une entrée aliases pour l'ancien domaine, avec ses clés ; la redirection, posée par qui contrôle l'ancien domaine, et l'alias, posé par le nouveau, valent ensemble acte de migration ; la redirection doit durer : garder le dépôt GitHub de l'ancien site, ou l'ancien domaine
une redirection sans en-tête CORS	chaque réponse, redirections comprises, porte Access-Control-Allow-Origin ; markpage seal check-host le vérifie
un hébergement nouveau, absent de la liste des suffixes figée	le vérificateur met sa liste à jour à chaque version ; d'ici là, le domaine est refusé, et la page le dit
le domaine perdu, ou la redirection d'un ancien domaine qui cesse	rien en phase 1 : ses documents ne se vérifient plus ; le journal gardera le dernier fichier de clés connu
un algorithme nouveau	une clé d'un algorithme inconnu est ignorée, non refusée : l'ajouter ne rend pas invérifiables les documents des autres clés
```

# Le journal (phase 2)

Les trois premières limites ci-dessus ont la même cause : l'heure d'un sceau n'est garantie par personne. Le journal est un **horodatage tiers**. La deuxième revue a montré qu'une conception hâtive n'y suffit pas ; il fera l'objet d'une spécification à part, qui devra satisfaire ces exigences :

- **Enregistrer des contenus, pas des noms.** Le journal enregistre l'empreinte de chaque payload signé, $\mathrm{SHA256}(p)$, et non l'identifiant du sceau : un identifiant est public, et un voleur pourrait le réemployer sous un faux contenu. L'empreinte d'un payload qui contient 16 octets aléatoires ne révèle rien de son contenu.
- **Enregistrer au moment du scellement.** Le CLI soumet l'empreinte au journal en scellant ; le journal la date. Un sceau est « daté par le journal » si son empreinte y figure à une date proche de `t`.
- **S'appliquer à toutes les clés.** Après une période de transition, une clé retirée n'est valide que pour les sceaux datés par le journal avant son `until` ; une clé compromise, avant son `compromised_since`.
- **Garder l'historique des fichiers de clés, à sens unique.** Le journal conserve chaque version du fichier de clés de chaque émetteur inscrit, et le vérificateur n'en accepte que les évolutions monotones :
  - une clé compromise le reste ;
  - un `until` ne recule pas ;
  - une révocation ne s'annule pas ;
  - une clé, une délégation ou un alias ne disparaît pas ;
  - une clé nouvelle n'est valide qu'à partir de sa première apparition ; on la publie quelques jours avant de s'en servir, pour ne pas refuser les documents du jour.

  C'est ce qui donne à l'endossement sa valeur : une clé endossée par une clé que le journal connaissait déjà.
- **Être vérifiable, pas cru.** Un dépôt Git aux dates de commit déclaratives n'est qu'un tiers de confiance. Le journal est un journal à arbre de Merkle, en ajout seul, dont les points de contrôle sont signés, contresignés par des témoins indépendants et ancrés (OpenTimestamps, ou un horodatage RFC 3161).
- **Prévenir hors bande.** L'émetteur donne à son inscription un contact qui n'est ni son domaine ni son compte GitHub ; il est prévenu quand son fichier de clés change.
- **Ne pas refuser les documents antérieurs.** Un sceau scellé avant l'inscription de l'émetteur reste vérifiable, avec la mention « antérieur au journal ».
- **Ménager la vie privée.** Demander au journal une empreinte lui dit quel document on vérifie ; le vérificateur télécharge plutôt les points de contrôle et une preuve d'inclusion portée par le sceau ou fournie par l'émetteur.

Le journal ne ferme pas tout : qui prend le contrôle du domaine peut encore sceller au jour même. Il le rend visible (clé nouvelle non endossée, alerte à l'émetteur, historique public).

# Vie privée

- **markpage ne voit pas les sceaux** : les données sont dans le fragment de l'adresse, que le navigateur n'envoie pas ; un PDF déposé ou partagé ne quitte pas l'appareil ; la page n'a ni statistiques ni script tiers.
- **L'émetteur voit chaque vérification** (adresse IP, heure), quand la page lit sa clé ; un faux émetteur aussi, ce qui l'aide à relancer sa victime au bon moment.
- **L'appareil du destinataire garde des données** :
  - dans l'historique du navigateur, si l'on a suivi l'adresse du code ;
  - dans l'historique de l'application qui a lu le code ;
  - dans le stockage de v.markpage.org : les clés retenues, par domaine, le secret de la confirmation, et les sceaux dont la confirmation de l'IBAN a échoué.

  Scanner depuis la page évite les deux premiers : elle ne met pas les données dans son adresse.
- **Ce qui est publié** : les identifiants et statuts des documents révoqués ; le statut `payé`, si l'émetteur choisit de le publier ; les IBAN de `ibans`, déjà imprimés sur chaque facture.

# Le sceau et la signature PAdES

```tsv
	Sceau (code QR signé)	Signature PAdES
Certificat	aucun : la confiance vient du domaine	acheté auprès d'une autorité reconnue
Vérification	un navigateur, sur v.markpage.org	Acrobat Reader, ou l'outil DSS de la Commission européenne
Sur papier	oui, pour les champs	non
PDF en main	les octets du fichier, hors de l'emplacement du sceau	les octets du fichier, hors de l'emplacement de la signature
Heure	déclarée (phase 1) ; datée par le journal (phase 2)	horodatée par une autorité (PAdES B-T)
Valeur juridique	preuve technique	cachet électronique avancé ou qualifié (eIDAS)
Coût	nul	le certificat, chaque année
```

Les deux reposent sur le même principe pour le fichier. Une signature PAdES ajoutée après le sceau est une mise à jour incrémentale, que la vérification du sceau refuse ; les faire en une seule passe est un point ouvert.

Ni l'un ni l'autre ne fait d'une facture une **facture électronique** au sens de la réforme française : un format Factur-X, UBL ou CII, transmis par une plateforme agréée, obligatoire pour les assujettis à la TVA. Une association non assujettie n'y est pas soumise.

# Règles d'interprétation

Les revues ont relevé des points où deux implémentations conformes pourraient rendre des verdicts différents. Ils sont tranchés ici ; chacun a ses vecteurs de test négatifs.

```tsv
Point	Règle
Les nombres du gabarit	W entier sans zéro de tête ; s strictement positif ; x et y positifs ou nuls ; un point décimal au plus, suivi d'au moins un chiffre
L'encodage du code QR	ISO/IEC 18004, niveau M, deux segments (octet, puis alphanumérique), sans ECI ni FNC1, terminateur et remplissage de la norme
Les textes	en UTF-8 et déjà en NFC ; aucune normalisation à la vérification ; Unicode 15.1 pour la version 1
Le JSON du fichier de clés	UTF-8 sans marque d'ordre ; une clé en double refuse le fichier ; les chaînes comparées après décodage des échappements ; version est l'entier 1
Les dates du fichier de clés	AAAA-MM-JJTHH:MM:SSZ exactement : T et Z majuscules, sans fraction, sans seconde 60
Le base64url	sans remplissage, bits inutilisés nuls, une seule forme admise
L'endossement	CBOR déterministe ["markpage-seal-endorse-v1", issuer, kid, x, from] : textes, 32 octets, entier
Les clés retenues	le couple (domaine du sceau, valeur x) ; l'endossement se vérifie avec une valeur retenue pour ce domaine
La délégation	le fichier du domaine enregistrable est lu ; la délégation porte la valeur x de chaque clé
L'alias	n'est employé que si le fichier a été atteint par une redirection depuis iss ; ses clés ne se confondent pas avec celles du fichier
Le code de paiement admis	son IBAN égal au champ iban, espaces ôtées ; son montant égal au premier champ montant, lu en euros, à deux décimales
La révocation	vaut dès sa publication ; since n'est qu'affiché ; un statut inconnu vaut révocation
Les membres inconnus	ignorés ; une clé d'alg inconnu ignorée ; tout autre défaut refuse le fichier
Ed25519	la règle de libsodium : S canonique, A et R canoniques et d'ordre non faible, vérification sans cofacteur
Les redirections	https à chaque saut ; Access-Control-Allow-Origin à chaque réponse
La liste des suffixes publics	celle de la version du vérificateur, nommée dans ses vecteurs de test ; le CLI et la page d'une même version emploient la même
L'algorithme de vérification	chaque verdict entre guillemets termine l'algorithme ; « ajouter » complète le verdict
```

# Décisions, points ouverts, phases

Décisions :

```tsv
Question	Décision	Raison
L'empreinte	SHA-256 des octets du PDF, hors d'un emplacement à la syntaxe exacte	le fichier entier est lié ; l'empreinte du texte laissait passer des faux
Le code dans l'emplacement	régénéré depuis l'adresse, la version et le masque, et comparé octet pour octet ; boîte et matrice fixées dans le dictionnaire haché ; fond blanc	le décodage laissait dessiner un autre code ; à paramètres fixés, l'encodage est déterministe
L'appel du sceau	écrit par markpage, seul et en dernier, après un contenu de page encadré par q et Q	le modèle ne décide pas de ce qu'on voit du sceau
Le scellement	rendu hors ligne ; structure contrôlée ; champs relus ; rendu final contrôlé (un seul code, la boîte module pour module, aucun IBAN étranger) ; marqueur unique	on scelle ce qui a été relu, et ce qu'on voit du document final est ce qu'on a contrôlé
Le format	CBOR déterministe de 400 octets au plus, en base32 ; Ed25519 strict, règle de libsodium ; règles d'analyse et vecteurs de test	deux implémentations rendent le même verdict
Ce qui est signé	type d'une liste fermée, champs dont la nature fixe l'alphabet, un IBAN seulement dans le champ iban, identifiant aléatoire, heure, empreinte	rien d'affiché n'est laissé libre au faussaire, pas même un caractère invisible
Le domaine	grammaire stricte, liste des suffixes figée et datée, sous-domaines délégués avec la valeur de leurs clés, alias pour migrer, affichage entier	contre les adresses internes, les sous-domaines repris et les suffixes trompeurs ; pour durer dix ans
La vérification	origine dédiée avec en-têtes ; le fichier d'abord ; deux verdicts ; IBAN masqué jusqu'à la confirmation, positions fixes par appareil ; la page source du paiement	le verdict dit exactement ce qui a été vérifié
La clé	scrypt, rangée hors des dépôts et des dossiers synchronisés ; jamais retirée ; liée par sa valeur, non par son nom ; retenue par l'appareil ; clé compromise refusée ; algorithme inconnu ignoré	une clé qui fuit se casse moins vite ; une clé nouvelle se remarque ; un algorithme nouveau ne casse rien
Le temps	déclaré en phase 1, et dit comme tel ; daté par le journal en phase 2	ne pas promettre ce qu'on ne garantit pas
```

Points ouverts :

- **Le nom** : « sceau » (`seal`), ou « cachet », que eIDAS emploie déjà.
- **La taille du code** : à mesurer sur les modèles réels ; la borne de 400 octets donne au plus la version 18.
- **Le partage vers la page** : faire de v.markpage.org une application web installable qui reçoive un PDF partagé depuis le téléphone.
- **La signature hors du CLI** : depuis une origine dédiée qui calcule elle-même l'empreinte du PDF et en montre un rendu ; ou par une action GitHub dont l'approbation porte sur le PDF rendu. À spécifier après la phase 1.
- **Sceau et PAdES dans le même fichier.**
- **L'implémentation de référence.** Plusieurs constats des revues ne se tranchent que par un contrôle exécutable : l'encodage normatif, le rendu final, les vecteurs négatifs. La prochaine étape est une implémentation de référence et son jeu de vecteurs, plutôt qu'une nouvelle relecture du seul texte.

Phases :

```tsv
Phase	Contenu	Ce qu'on peut faire ensuite
1. Sceller et vérifier, sans service	le bloc seal, le type et les champs typés ; le rendu hors ligne, le contrôle de la structure, la relecture des champs, le contrôle du rendu final ; l'objet du sceau, son appel écrit par markpage, le marqueur, l'emplacement régénéré ; CBOR, base32, Ed25519 strict, les vecteurs de test ; markpage seal keygen, pdf --seal, seal verify, seal check-host ; la clé scrypt et l'endossement ; v.markpage.org sur une origine dédiée, les deux parcours, les deux verdicts, les clés retenues, la confirmation active ; les règles du domaine, les délégations, les alias ; la révocation, les statuts, la liste ibans	une association scelle depuis le CLI ; n'importe qui vérifie un fichier en le déposant, ou un papier en le scannant ; l'heure reste déclarée, et c'est dit
2. Le journal	une spécification à part ; l'horodatage tiers des payloads ; l'historique monotone des fichiers de clés ; points de contrôle signés, témoins, ancrage ; l'alerte hors bande	l'antidatage, la clé retirée ou volée sont fermés ; le domaine repris devient visible
3. La signature hors du CLI	l'origine de signature dédiée ; l'action GitHub à approbation sur rendu	le trésorier scelle depuis markpage.org ou par une action relue
4. PAdES	la signature du PDF avec un certificat, et sa combinaison avec le sceau	un cachet électronique au sens d'eIDAS, pour qui en a besoin
```
