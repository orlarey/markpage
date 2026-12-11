---
title: Le sceau
subtitle: Un code QR signé pour prouver qu'un document vient bien de son émetteur
author: Yann Orlarey
organization: EMERAUDE (GRAME/INRIA/INSA)
date: 11 décembre 2026
document-style: article-a4
language: fr
---

::: toc+
- **Objet** — rendre vérifiable, avec un téléphone, qu'une facture, un devis ou un reçu vient bien de son émetteur.
- **Le principe** — deux vérifications : le fichier, octet pour octet ; ou, sur papier, les champs.
- **Ce qui est signé** — le type, les champs typés et bornés, l'identifiant, l'heure déclarée, l'empreinte.
- **L'empreinte des octets** — un emplacement réservé, à la syntaxe exacte, qui porte le sceau et son code QR.
- **Pourquoi pas l'empreinte du texte** — les falsifications qui ont fait abandonner la première version.
- **Le format** — le payload, le domaine, la clé publiée, la révocation, les règles d'analyse.
- **Sceller** — un rendu hors ligne, un PDF contrôlé, une clé bien gardée.
- **Vérifier** — sur une origine dédiée ; le fichier d'abord ; deux verdicts distincts.
- **Ce que la phase 1 garantit, et ce qu'elle ne garantit pas** — dit sans détour.
- **Le journal (phase 2)** — ce qu'il doit établir, et les exigences de sa conception.
- **Vie privée** — ce que voient markpage, l'émetteur et l'appareil du destinataire.
- **Le sceau et la signature PAdES**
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
Cette spécification a été revue deux fois par des relecteurs chargés de la casser. La première revue a montré que l'empreinte du **texte** extrait laissait passer des faux visibles (section *Pourquoi pas l'empreinte du texte*) : on hache depuis les **octets**. La seconde n'a pas réussi à forger un fichier scellé, mais a trouvé des failles autour : un journal qui enregistrait des identifiants et non des contenus, une page de vérification sur l'origine de l'éditeur, des sous-domaines et suffixes trompeurs, un verdict « authentique » qui en disait trop, un rendu qui chargeait des ressources distantes au scellement, et un contenu d'emplacement qu'une autre implémentation n'aurait pas reproduit. Cette version les corrige, et sépare ce qui ne demande aucun service (phase 1) du journal (phase 2), qui fera l'objet d'une spécification à part.
:::

# Le principe

```mermaid
sequenceDiagram
  participant E as Émetteur (trésorier)
  participant D as Domaine de l'émetteur
  participant R as Destinataire
  participant V as v.markpage.org
  E->>D: publie la clé publique (une fois)
  E->>E: rend le PDF hors ligne, le contrôle, hache ses octets, signe, écrit le sceau
  E->>R: envoie le PDF (ou le papier)
  R->>V: dépose le PDF (ou scanne le papier depuis la page)
  V->>D: lit la clé publique
  V->>R: fichier vérifié : émis par assa-azekka.fr, facture 2026-042, 340,00 €
```

Il y a **deux vérifications**, et la page de vérification ne les confond jamais :

```tsv
Vérification	Comment	Verdict	Ce qu'il couvre
du fichier	on dépose le PDF reçu sur v.markpage.org ; la page lit le sceau dans le fichier	« Fichier vérifié »	tout le fichier, octet pour octet : texte, images, liens, mise en page
des champs	on scanne le code QR d'un document papier depuis la page v.markpage.org	« Champs vérifiés — le reste du document ne l'est pas »	le type et les champs seulement ; le destinataire les compare au papier
```

Un PDF reçu sur un téléphone se vérifie donc en le partageant vers v.markpage.org (ou en l'y déposant), pas en scannant l'écran avec le même téléphone. La vérification des champs est celle du papier.

La confiance repose sur le **domaine** : est authentique ce qui est signé par une clé que publie `assa-azekka.fr`. Ce que cela garantit, et ce que cela ne garantit pas encore, est dit à la section *Ce que la phase 1 garantit*.

# Ce qui est signé

```tsv
Élément	Contenu	Rôle
le type	une valeur d'une liste fermée : facture, devis, avoir, reçu fiscal, attestation, courrier, contrat, autre	une facture et un devis aux mêmes champs ne se confondent pas ; un faussaire ne peut pas écrire dans le type
les champs	de 1 à 6 triplets (étiquette, valeur, nature)	ce que le destinataire compare, y compris sur papier
l'identifiant	16 octets aléatoires, tirés au scellement	nomme ce sceau-là : registre, révocation
l'heure	l'heure du scellement, déclarée par l'émetteur	l'âge du document ; une heure déclarée, que seul le journal pourra garantir
l'empreinte	SHA-256 des octets du PDF, hors de l'emplacement réservé	le fichier entier
```

**La nature d'un champ** est l'une de : `texte`, `référence`, `date`, `montant`, `iban`. Elle dit au vérificateur comment afficher le champ et lequel faire confirmer : un champ `iban` (au plus un) déclenche la confirmation active (section *Vérifier*). Le document déclare type et champs dans son front matter ; c'est le modèle qui les fixe :

```yaml
seal:
  type: facture
  fields:
    - [Facture, 2026-042, référence]
    - [Montant, "340,00 €", montant]
    - [Client, M. Jean Dupont, texte]
    - [IBAN, FR76 3000 4000 0312 3456 7890 143, iban]
```

**Les bornes**, comptées en points de code Unicode après normalisation NFC : étiquette de 1 à 16, valeur de 1 à 40. Caractères admis : lettres et chiffres (catégories Unicode L et N), l'espace U+0020, et `. , ; : ! ? ' ’ « » ( ) / - – € % + & @ #` ; pas d'espace en tête ni en fin, pas deux espaces de suite. Tout le reste est refusé, au scellement comme à la vérification : caractères de contrôle, de mise en forme ou de sens d'écriture, emoji, ✓. Un faussaire ne peut pas écrire dans un champ un faux bandeau « authentique ».

Règle pour les modèles : **mettre dans les champs ce qu'on falsifie**. Pour une facture ou un devis, le numéro, le montant et l'IBAN ; pour un reçu fiscal, le donateur, le montant, l'année et l'article du CGI ; pour une attestation, la personne et l'objet.

# L'empreinte des octets

Le sceau fait partie du PDF ; l'empreinte ne peut donc pas porter sur tout le fichier. Comme pour une signature PAdES, on réserve dans le fichier un **emplacement** de taille fixe, exclu de l'empreinte, que le sceau vient remplir après la signature.

```text
 0                       a                          b                   n
 |    octets hachés      |  emplacement (L octets)   |   octets hachés   |
 | …/MarkpageSeal [0 0000001234 0000066770 0000003310]… stream … endstream …%%EOF
```

## Le marqueur

Le dictionnaire de l'objet graphique (*Form XObject*) qui porte l'emplacement contient exactement les octets ASCII :

```text
/MarkpageSeal [0 AAAAAAAAAA BBBBBBBBBB RRRRRRRRRR]
```

où `AAAAAAAAAA` est $a$, `BBBBBBBBBB` est $b$ et `RRRRRRRRRR` est $n - b$, chacun en décimal sur **exactement dix chiffres**, complété de zéros à gauche, séparés par une seule espace. Ce dictionnaire est un objet direct du fichier (pas dans un flux d'objets) et précède l'emplacement : il est haché. Les octets `/MarkpageSeal` n'apparaissent **nulle part ailleurs** dans le fichier : le scelleur refuse un document qui les contiendrait (un lien vers une page de ce nom, par exemple), en le disant. L'emplacement est le contenu de cet objet, non compressé, de longueur L = 65 536 octets ; sa matrice (`/Matrix`) et sa boîte (`/BBox`), hachées, placent un module du code QR à l'endroit et à la taille voulus.

## Le contenu de l'emplacement

L'emplacement a une syntaxe exacte : une ligne de commentaire qui porte l'adresse du sceau, puis un dessin du code QR fait seulement de rectangles en coordonnées entières de modules, puis des espaces jusqu'à L octets.

```ebnf
gap = "% markpage-seal ", sealUrl, nl, { rect }, "f", nl, { " " } ;
rect = int, " ", int, " ", int, " ", int, " re", nl ;
int = digit, { digit } ;
```

`nl` est l'octet 0x0A ; `int` est un entier sans zéro de tête (sauf `0`). Chaque rectangle `x y w h re` couvre des modules noirs, dans un repère dont l'unité est le module et l'origine le coin inférieur gauche de la zone de silence (4 modules autour du code).

**On ne réencode pas, on décode.** Deux encodeurs de codes QR courants ne choisissent pas toujours le même masque (sur 200 sceaux d'essai, trois bibliothèques n'ont produit le même dessin que 110 fois) : exiger qu'une implémentation reproduise octet pour octet le dessin d'une autre ferait refuser, après une mise à jour, des documents honnêtes qu'on garde dix ans. Le vérificateur fait donc l'inverse : il lit les rectangles, reconstitue la grille des modules, la **décode** comme le ferait un lecteur de codes QR, et exige que le contenu décodé soit exactement l'adresse de la première ligne. Le décodage, lui, n'a qu'un résultat.

```algorithm "Vérifier l'emplacement d'un PDF"
Input: les octets P du fichier
Output: l'adresse u du sceau, ou un refus
if les octets /MarkpageSeal n'apparaissent pas exactement une fois dans P then « pas un PDF scellé par markpage » end
lire le marqueur ; if sa syntaxe n'est pas exactement celle du marqueur then « marqueur invalide » end
(a, b, r) ← ses trois nombres ; if b − a ≠ L or b + r ≠ |P| then « fichier modifié après le scellement » end
analyser P[a, b) selon la grammaire gap ; if échec then « emplacement invalide » end
u ← l'adresse de la première ligne
G ← la grille des modules noirs couverts par les rectangles
if décoder(G) ≠ u then « le code dessiné n'est pas celui du sceau » end
return u
```

**L'empreinte** est $h = \mathrm{SHA256}(P[0, a) \parallel P[b, n))$ ; elle est dans le payload, que porte $u$.

Ce que cela donne :

- **Le fichier est lié tout entier** : texte, polices et leurs tables de correspondance, positions des glyphes, couleurs, images, liens, pièces jointes, formulaires. Un octet changé, une annotation ajoutée, une mise à jour incrémentale (qui allonge le fichier), un réenregistrement : la vérification échoue. La seconde revue l'a éprouvé sur une implémentation d'essai, sans le mettre en défaut.
- **Le code visible est lié au fichier** : on ne peut pas recoller dans un fichier le sceau d'un autre document, puisque l'adresse de l'emplacement doit être celle dont l'empreinte et la signature correspondent.
- **La vérification ne lit pas le PDF** : elle cherche une chaîne, lit trois nombres, analyse une grammaire de rectangles, décode une grille et calcule un SHA-256. Pas d'interprète PDF exposé à un fichier piégé.
- **Le fichier scellé est l'archive.** Un nouveau rendu du même `.md` ne donne pas les mêmes octets ; on vérifie toujours le fichier envoyé.

# Pourquoi pas l'empreinte du texte

La première version hachait le texte extrait du PDF, normalisé, pour qu'on vérifie avec `pdftotext`. Mais ce qu'un PDF **montre** (des glyphes à des positions) et ce qu'on en **extrait** (le texte Unicode associé) sont deux couches indépendantes. La première revue a produit, avec l'empreinte du texte de l'original : « Règlement à 90 jours » affiché pour « 30 » extrait (table de correspondance truquée) ; « TVA applicable » (le mot « non » en blanc) ; « ‐240,00 € » lu comme un montant négatif (un trait que la normalisation supprimait) ; un reçu fiscal dont la case cochée passe de l'article 200 à l'article 238 bis (glyphes déplacés) ; une annotation qui change l'IBAN. Et des documents honnêtes échouaient selon l'extracteur (un nom en arabe, un emoji). L'empreinte des octets n'a aucun de ces défauts.

# Le format

## L'adresse et le payload

Le code QR porte une adresse, pour qu'un appareil photo mène à la page de vérification ; les données sont dans le **fragment**, que le navigateur n'envoie pas au serveur.

```ebnf
sealUrl = "https://v.markpage.org/#", data ;
data = base32 ;
```

`data` est l'encodage base32 (RFC 4648, alphabet `A–Z` et `2–7`, majuscules, sans remplissage, forme canonique) du payload suivi de sa signature Ed25519 (64 octets). Le code QR a deux segments : le préfixe en mode octet, `data` en mode alphanumérique (5,5 bits par caractère au lieu de 8). Le payload est une table CBOR (RFC 8949) à clés entières, en encodage déterministe (section 4.2.1) :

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

- base32 canonique ; CBOR déterministe, et refusé s'il ne l'est pas ; exactement ces huit clés ; aucune donnée après la signature ; types, longueurs et caractères vérifiés avant tout affichage ;
- un sceau dont `t` dépasse de plus de 24 heures l'heure du vérificateur est refusé ;
- Ed25519 selon la RFC 8032, vérification stricte : `S` canonique, clés publiques d'ordre faible refusées ; la version 1 est Ed25519 et SHA-256, rien d'autre ;
- un sceau mal formé est refusé en entier, sans affichage partiel.

Un **jeu de vecteurs de test** (clés, payloads, `data`, emplacements, PDF scellés, et autant de cas à refuser) accompagne l'implémentation de référence ; toute autre implémentation doit le passer.

## Le domaine

```ebnf
iss = label, { ".", label } ;
label = alnum, [ { alnum | "-" }, alnum ] ;
```

`alnum` est une lettre minuscule ASCII ou un chiffre. En outre :

- **pas d'adresse IP ni de nom interne** : la dernière étiquette n'est pas numérique, et le suffixe public de `iss` figure dans la *Public Suffix List* (section ICANN ou section privée), dans une version figée, livrée avec le vérificateur et datée ; `.local`, `.lan`, `.internal`, `.home.arpa` et leurs pareils sont refusés ;
- un nom internationalisé s'écrit sous sa forme ASCII (`xn--…`) et s'affiche ainsi, avec un avertissement ;
- **un sous-domaine doit être délégué** : si `iss` n'est pas son propre domaine enregistrable (au sens de cette liste, section privée comprise : `assa-azekka.github.io` l'est, `old.assa-azekka.fr` ne l'est pas), le fichier de clés du domaine enregistrable doit le nommer dans `delegates`. Une entrée DNS oubliée qui pointe vers un hébergement repris ne suffit donc pas à sceller au nom de l'association.

**Lire la clé** : `GET https://<iss>/.well-known/markpage-seal.json`. Le serveur doit répondre avec l'en-tête `Access-Control-Allow-Origin: *`. Les redirections sont suivies, mais l'adresse finale doit rester dans le même domaine enregistrable que `iss` (de `assa-azekka.fr` vers `www.assa-azekka.fr`) ; sinon la clé est refusée. Une note d'hébergement accompagne la spécification : GitHub Pages (le dossier `.well-known` est ignoré par Jekyll sans `include`), Netlify, un hébergement mutualisé.

## La clé publiée

```json
{
  "format": "markpage-seal-keys",
  "version": 1,
  "issuer": "assa-azekka.fr",
  "name": "Association ASSA-AZEKKA",
  "delegates": [],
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

- `issuer` est égal au domaine d'où le fichier est lu ; `name` a au plus 64 caractères, sous les règles des champs, et s'affiche comme ce que l'émetteur dit de lui-même.
- `from` et `until` sont des instants UTC au format RFC 3339 avec `Z` ; l'intervalle est fermé. Un `kid` n'apparaît qu'une fois.
- **Une nouvelle clé est endossée par la précédente** : `endorsed.sig` est la signature, par la clé `by`, du triplet (`issuer`, `kid`, `x`) de la nouvelle. Une clé non endossée (la première d'un émetteur, ou une clé publiée par qui a pris le contrôle du domaine sans la clé précédente) est acceptée, mais signalée (section *Vérifier*).
- `compromised_since`, sur une clé, déclare qu'elle a été volée à cette date. Comme l'heure d'un sceau est déclarée par le signataire, aucune date ne sépare les sceaux honnêtes de ceux du voleur : **en phase 1, tous les sceaux d'une clé compromise sont refusés**. Le journal permettra d'en sauver les sceaux antérieurs (phase 2).
- **Révocation par identifiant** : `id` en base64url sans remplissage, comparé **après décodage** ; `status` vaut `annulé` ou `remplacé` (le document ne vaut plus), ou `payé` (une facture déjà réglée : contre la relance frauduleuse d'une vraie facture). Publier `payé` est un choix de l'émetteur, qui révèle qu'une facture a été payée à quiconque en a une copie.

## Le registre

L'émetteur tient la liste de ce qu'il a scellé : `seals.jsonl`, une ligne par sceau (identifiant, heure, type, champs, empreinte), dans le dépôt **privé** de ses documents, à côté de chaque PDF scellé. Il contient des noms et des IBAN : il ne se publie pas.

# Sceller

**Dans le document.** Le modèle déclare le type et les champs (`seal:`) et réserve la place du code par un bloc `seal`, à côté de la signature ou en bas de la dernière page ; le bloc écrit la légende : « Vérifier ce document : v.markpage.org — émetteur assa-azekka.fr ».

````markdown
```seal
```
````

**Un rendu hors ligne.** La revue a montré qu'un rendu qui charge des ressources au moment de sceller fait signer ce que sert un serveur tiers, et non ce que le trésorier a relu. Au scellement, toute requête réseau est interdite. Les images sont des fichiers locaux ; les polices viennent du cache local, rempli à l'avance et vérifié par empreinte ; le style et les modèles d'un magasin sont ceux du commit figé par le document. Une requête qui sortirait de ce cadre interrompt le scellement.

**Un PDF contrôlé.** Avant de hacher, le scelleur vérifie que le PDF ne contient ni JavaScript, ni action d'ouverture, ni pièce jointe, ni contenu optionnel, ni formulaire, ni annotation autre que des liens, et qu'aucune autre image de code QR de paiement n'est dans le modèle (un code SEPA, par exemple, qu'un faussaire voudrait faire passer pour celui de l'émetteur). Un PDF ainsi contrôlé s'affiche de la même façon dans tous les lecteurs.

```algorithm "Sceller un document"
Input: la source m, la clé privée k (identifiant kid), le domaine iss
Output: le PDF scellé
(type, f) ← le type et les champs de seal ; vérifier les bornes
P ← rendre m hors ligne, avec l'objet du sceau et son emplacement de L espaces ; contrôler P
if les octets /MarkpageSeal apparaissent ailleurs que dans le marqueur then refuser end
écrire le marqueur [0 a b n−b]
h ← SHA256(P[0, a) ‖ P[b, n))
id ← 16 octets aléatoires ; t ← maintenant
p ← CBOR{v: 1, iss, kid, id, t, type, f, h} ; s ← Ed25519.sign(k, p)
u ← "https://v.markpage.org/#" ‖ base32(p ‖ s)
P[a, b) ← "% markpage-seal " ‖ u ‖ nl ‖ les rectangles du code QR de u ‖ "f" ‖ nl ‖ des espaces
vérifier P comme le ferait le vérificateur ; ajouter (id, t, type, f, h) au registre
return P
```

**Les commandes**, en phase 1 :

`markpage seal keygen --issuer assa-azekka.fr`
:   crée la paire de clés : la clé privée chiffrée (ci-dessous), et le fichier `markpage-seal.json` à publier ; avec `--endorse <ancienne clé>`, endosse la nouvelle.

`markpage pdf facture-2026-042.md --seal ~/.config/markpage/assa.key --register seals.jsonl`
:   demande la phrase de passe, rend hors ligne, contrôle, hache, signe, écrit le sceau, vérifie le résultat, et ajoute la ligne au registre.

`markpage seal verify <fichier.pdf>`
:   applique la vérification du fichier, comme la page de vérification ; avec `--offline` et un fichier de clés local, sans réseau, en le disant (« révocations non vérifiées »).

**La garde de la clé.** La clé privée est chiffrée par une phrase de passe avec scrypt (N = 2^17, r = 8, p = 1) et AES-256-GCM, dans un format propre et documenté ; le chiffrement PKCS#8 par défaut de Node (PBKDF2, 2 048 itérations) ne suffit pas, une phrase de passe ordinaire se cassant vite si le fichier fuit. Le CLI refuse une clé rangée dans un dépôt Git (elle finirait par y être commise) ou lisible par d'autres utilisateurs. Elle n'est jamais dans le magasin de styles, ni dans un navigateur, en phase 1.

# Vérifier

## Une origine dédiée

La page de vérification est servie depuis **sa propre origine**, `v.markpage.org`, et non depuis markpage.org : l'éditeur ouvre des documents venus de liens et rend du Mermaid et du MathJax, et une faille de script dans l'éditeur ne doit pas pouvoir toucher la vérification (empoisonner la liste des émetteurs déjà vus, scripter la page). Elle est hébergée là où l'on peut poser de vrais en-têtes HTTP, ce que GitHub Pages ne permet pas : une politique de sécurité de contenu stricte, sans script tiers ni statistiques ; `frame-ancestors 'none'` ; aucun contenu d'utilisateur ; aucun stockage partagé avec markpage.org.

## Les deux parcours

**Le fichier d'abord.** On ouvre v.markpage.org et on y dépose le PDF (ou on l'y partage depuis le téléphone). Le fichier ne quitte pas l'appareil. La page applique *Vérifier l'emplacement*, puis *Vérifier le sceau* avec l'adresse trouvée, puis compare l'empreinte. Verdict : **« Fichier vérifié »**.

**Le papier.** On ouvre v.markpage.org soi-même et on scanne le code avec la caméra, depuis la page. La page ne lit que `data`, quelle que soit l'adresse inscrite dans le code : un code qui mènerait à une imitation (`markpaqe.org`) n'a pas d'effet sur ce parcours. Verdict : **« Champs vérifiés — le reste du document ne l'est pas »**.

```algorithm "Vérifier le sceau"
Input: l'adresse u, et les octets P du fichier s'il a été déposé
Output: le verdict et ce qu'on affiche
(p, s) ← base32⁻¹(data de u), les 64 derniers octets étant s ; analyse stricte de p ; if échec then « sceau illisible » end
if iss viole les règles du domaine then « émetteur invalide » end
K ← lire la clé de iss, sous les règles de lecture ; if échec then « clé de l'émetteur introuvable » end
if iss n'est pas enregistrable and iss ∉ délégués du domaine enregistrable then « sous-domaine non délégué » end
c ← la clé kid de K ; if c manque or t ∉ [c.from, c.until] then « clé inconnue ou hors de sa période » end
if c.compromised_since existe then « clé compromise : ce sceau ne peut pas être vérifié » end
if non Ed25519.verify(c.x, p, s) then « sceau falsifié » end
if P est donné and SHA256(P[0, a) ‖ P[b, |P|)) ≠ h then « fichier modifié après le scellement » end
if id ∈ K.revoked then le verdict du statut end
verdict ← « Fichier vérifié » if P est donné else « Champs vérifiés — le reste du document ne l'est pas »
if c.until existe then ajouter « clé retirée le … : l'heure de ce document ne peut pas être garantie » end
if c n'est pas endossée then ajouter « clé non endossée par une clé précédente » end
```

**Les statuts** : `annulé` et `remplacé` donnent un verdict rouge, « ce document ne vaut plus » ; `payé` donne un verdict orange, « facture déjà réglée le … : ne la payez pas une seconde fois ».

## Ce que la page affiche, et dans quel ordre

1. le **verdict**, dans sa forme exacte : « Fichier vérifié » ou « Champs vérifiés — le reste du document ne l'est pas », avec ses mentions (clé retirée, clé non endossée) ;
2. le **domaine** de l'émetteur, en grand, **entier et sans mise en évidence partielle** : une partie en gras ferait lire `assa-azekka.fr` dans `assa-azekka.fr.eu.org` ; une mention neutre « première vérification de ce domaine sur cet appareil » le cas échéant ;
3. le **type** et l'**âge** (« facture scellée il y a 3 jours, selon l'émetteur ») ;
4. les **champs**, dans un cadre qui dit qu'ils viennent de l'émetteur ;
5. le **nom** que l'émetteur se donne, présenté comme tel ;
6. pour un champ de nature `iban`, une **confirmation active** : « tapez les caractères 6, 13, 19 et 24 de l'IBAN que vous lisez sur le document », positions tirées au hasard à chaque vérification. Comparer 27 caractères à l'œil sur un téléphone n'est pas fiable ; des positions imprévisibles empêchent un faussaire de choisir un IBAN qui ressemble au vrai aux endroits contrôlés.

# Ce que la phase 1 garantit, et ce qu'elle ne garantit pas

**Elle garantit**, si le verdict est « Fichier vérifié » : que le détenteur d'une clé publiée par ce domaine a scellé exactement ce fichier ; si le verdict est « Champs vérifiés » : qu'il a scellé un document de ce type portant ces champs.

**Elle ne garantit pas**, et la page de vérification le dit quand cela s'applique :

```tsv
Limite	Ce qui se passe	Ce qui la réduit en phase 1	Ce qui la fermera
l'heure	l'heure d'un sceau est déclarée par l'émetteur : il peut antidater, par exemple un reçu fiscal sur l'année précédente	rien : l'âge affiché est « selon l'émetteur »	le journal (phase 2) : un horodatage tiers
une clé retirée	un ancien trésorier, ou un vieil ordinateur, garde la clé et scelle des documents datés de sa période	la mention « clé retirée : l'heure ne peut pas être garantie »	le journal : seuls les sceaux enregistrés avant le retrait
une clé volée	le voleur scelle et antidate	la phrase de passe et scrypt ; la clé déclarée compromise, dont tous les sceaux sont alors refusés	le journal : les sceaux enregistrés avant le vol restent valides
le domaine repris	site piraté, prestataire, domaine expiré racheté : une clé nouvelle, datée d'aujourd'hui	la mention « clé non endossée » ; la mention de premier contact	le journal : l'historique du fichier de clés, à sens unique, et l'alerte à l'émetteur
un domaine ressemblant	le faussaire publie sa clé sur assa-azekka-asso.fr	le domaine affiché entier, sans mise en gras trompeuse	rien : c'est au destinataire de connaître le vrai domaine
un faux vérificateur	le code mène à une imitation de v.markpage.org	vérifier en ouvrant v.markpage.org soi-même	une application de vérification
le papier altéré	une ligne changée hors des champs	le verdict « le reste du document ne l'est pas » ; des champs bien choisis	rien : sans le fichier, seuls les champs sont vérifiables
```

Le sceau n'a pas de statut juridique propre : ce n'est pas un cachet électronique au sens d'eIDAS, mais une preuve technique qui s'ajoute au document.

# Le journal (phase 2)

Les trois premières limites ci-dessus ont la même cause : l'heure d'un sceau n'est garantie par personne. Le journal est un **horodatage tiers**. La seconde revue a montré qu'une conception hâtive n'y suffit pas ; il fera l'objet d'une spécification à part, qui devra satisfaire ces exigences :

- **Enregistrer des contenus, pas des noms.** Le journal enregistre l'empreinte de chaque payload signé, $\mathrm{SHA256}(p)$, et non l'identifiant du sceau : un identifiant est public, et un voleur pourrait le réemployer sous un faux contenu. L'empreinte d'un payload qui contient 16 octets aléatoires ne révèle rien de son contenu.
- **Enregistrer au moment du scellement.** Le CLI soumet l'empreinte au journal en scellant ; le journal la date. Un sceau est « daté par le journal » si son empreinte y figure à une date proche de `t`.
- **S'appliquer à toutes les clés.** Après une période de transition, une clé retirée n'est valide que pour les sceaux datés par le journal avant son `until` ; une clé compromise, avant son `compromised_since`.
- **Garder l'historique des fichiers de clés, à sens unique.** Le journal conserve chaque version du fichier de clés de chaque émetteur inscrit, et le vérificateur n'en accepte que les évolutions monotones : une clé compromise le reste, un `until` ne recule pas, une révocation ne s'annule pas, une clé nouvelle n'est valide qu'à partir de sa première apparition (publiée quelques jours avant de servir, pour ne pas refuser les documents du jour).
- **Être vérifiable, pas cru.** Un dépôt Git aux dates de commit déclaratives n'est qu'un tiers de confiance. Le journal est un journal à arbre de Merkle, en ajout seul, dont les points de contrôle sont signés, contresignés par des témoins indépendants et ancrés (OpenTimestamps, ou un horodatage RFC 3161).
- **Prévenir hors bande.** L'émetteur donne à son inscription un contact qui n'est ni son domaine ni son compte GitHub ; il est prévenu quand son fichier de clés change.
- **Ne pas refuser les documents antérieurs.** Un sceau scellé avant l'inscription de l'émetteur reste vérifiable, avec la mention « antérieur au journal ».
- **Ménager la vie privée.** Demander au journal une empreinte lui dit quel document on vérifie ; le vérificateur télécharge plutôt les points de contrôle et une preuve d'inclusion portée par le sceau ou fournie par l'émetteur.

Le journal ne ferme pas tout : qui prend le contrôle du domaine peut encore sceller au jour même. Il le rend visible (clé non endossée, alerte à l'émetteur, historique public).

# Vie privée

- **markpage ne voit pas les sceaux** : les données sont dans le fragment de l'adresse, que le navigateur n'envoie pas ; un PDF déposé ne quitte pas l'appareil ; la page n'a ni statistiques ni script tiers.
- **L'émetteur voit chaque vérification** (adresse IP, heure), quand la page lit sa clé ; un faux émetteur aussi, ce qui l'aide à relancer sa victime au bon moment.
- **L'appareil du destinataire garde les données** : dans l'historique du navigateur si l'on a suivi l'adresse du code, et dans celui de l'application qui a lu le code. Scanner depuis la page l'évite : elle ne met pas les données dans son adresse.
- **Ce qui est publié** : les identifiants et statuts des documents révoqués ; le statut `payé`, si l'émetteur choisit de le publier.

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

Les deux reposent sur le même principe pour le fichier. Une signature PAdES ajoutée après le sceau est une mise à jour incrémentale, que la vérification du sceau refuse ; les faire en une seule passe est un point ouvert. Ni l'un ni l'autre ne fait d'une facture une **facture électronique** au sens de la réforme française (Factur-X, UBL ou CII, transmise par une plateforme agréée), obligatoire pour les assujettis à la TVA ; une association non assujettie n'y est pas soumise.

# Décisions, points ouverts, phases

Décisions :

```tsv
Question	Décision	Raison
L'empreinte	SHA-256 des octets du PDF, hors d'un emplacement à la syntaxe exacte	le fichier entier est lié ; l'empreinte du texte laissait passer des faux
Le code dans l'emplacement	vérifié en décodant les rectangles dessinés, pas en réencodant	deux encodeurs ne produisent pas le même dessin ; le décodage n'a qu'un résultat
Le scellement	rendu hors ligne, PDF contrôlé, marqueur unique	on scelle ce qui a été relu, et un PDF qui s'affiche partout pareil
Le format	CBOR déterministe en base32 ; Ed25519 strict ; règles d'analyse et vecteurs de test	deux implémentations rendent le même verdict
Ce qui est signé	type d'une liste fermée, champs typés et bornés, identifiant aléatoire, heure, empreinte	rien d'affiché n'est laissé libre au faussaire
Le domaine	grammaire stricte, liste des suffixes figée, sous-domaines délégués, affichage entier	contre les adresses internes, les sous-domaines repris et les suffixes trompeurs
La vérification	origine dédiée avec en-têtes ; le fichier d'abord ; deux verdicts ; confirmation active de l'IBAN	le verdict dit exactement ce qui a été vérifié
La clé	scrypt, hors des dépôts Git ; endossement des nouvelles clés ; clé compromise refusée	une clé qui fuit se casse moins vite ; une rotation se vérifie
Le temps	déclaré en phase 1, et dit comme tel ; daté par le journal en phase 2	ne pas promettre ce qu'on ne garantit pas
```

Points ouverts :

- **Le nom** : « sceau » (`seal`), ou « cachet », que eIDAS emploie déjà.
- **La taille du code** : à mesurer sur les modèles réels ; viser la version 15 au niveau M, réduire les champs au-delà.
- **Le partage vers la page** : faire de v.markpage.org une application web installable qui reçoive un PDF partagé depuis le téléphone.
- **La signature hors du CLI** : depuis une origine dédiée qui calcule elle-même l'empreinte du PDF et en montre un rendu ; ou par une action GitHub dont l'approbation porte sur le PDF rendu. À spécifier après la phase 1.
- **Sceau et PAdES dans le même fichier.**

Phases :

```tsv
Phase	Contenu	Ce qu'on peut faire ensuite
1. Sceller et vérifier, sans service	le bloc seal, le type et les champs typés ; le rendu hors ligne et le contrôle du PDF ; l'emplacement, le marqueur, la vérification par décodage ; CBOR, base32, Ed25519 strict, les vecteurs de test ; markpage seal keygen, pdf --seal, seal verify ; la clé scrypt et l'endossement ; v.markpage.org sur une origine dédiée, les deux parcours, les deux verdicts, la confirmation active ; les règles du domaine ; la révocation et les statuts	une association scelle depuis le CLI ; n'importe qui vérifie un fichier en le déposant, ou un papier en le scannant ; l'heure reste déclarée, et c'est dit
2. Le journal	une spécification à part ; l'horodatage tiers des payloads ; l'historique monotone des fichiers de clés ; points de contrôle signés, témoins, ancrage ; l'alerte hors bande	l'antidatage, la clé retirée ou volée sont fermés ; le domaine repris devient visible
3. La signature hors du CLI	l'origine de signature dédiée ; l'action GitHub à approbation sur rendu	le trésorier scelle depuis markpage.org ou par une action relue
4. PAdES	la signature du PDF avec un certificat, et sa combinaison avec le sceau	un cachet électronique au sens d'eIDAS, pour qui en a besoin
```
