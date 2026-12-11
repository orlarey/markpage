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
- **Le principe** — l'émetteur signe des champs, un identifiant et l'empreinte des octets du PDF ; le code QR porte le tout ; la clé publique est sur son domaine.
- **Ce qui est signé** — les champs, le type, l'identifiant, l'heure déclarée, l'empreinte.
- **L'empreinte des octets** — un emplacement réservé dans le PDF, hors de l'empreinte, que le code QR vient remplir.
- **Pourquoi pas l'empreinte du texte** — la version précédente de cette spécification, et les falsifications qui l'ont fait abandonner.
- **Le format** — le contenu du code QR, le domaine, la clé publiée, la révocation, le registre.
- **Sceller** — dans le document, dans le CLI, puis depuis une origine isolée ou une action GitHub.
- **Vérifier** — en scannant depuis la page de markpage.org, et en y déposant le PDF.
- **Le journal** — une trace publique, tenue par markpage.org, de ce que chaque émetteur a publié et quand.
- **Ce que le sceau garantit, et ce qu'il ne garantit pas** — les risques restants.
- **Vie privée** — ce que voient markpage.org, l'émetteur et l'appareil du destinataire.
- **Le sceau et la signature PAdES** — le même principe pour le fichier, deux usages.
- **Décisions et points ouverts**
- **Phases**
:::

# Objet

Une petite organisation (l'association ASSA-AZEKKA de `STYLE-STORE-SPEC.md`) émet des courriers, des devis, des factures, des reçus fiscaux et des attestations. Son destinataire doit pouvoir s'assurer qu'un document vient bien d'elle et n'a pas été modifié ; la fraude type est la vraie facture recopiée avec un autre IBAN.

La signature PAdES d'un PDF répond à la question, mais elle demande un certificat payant d'une autorité reconnue, ne se vérifie guère qu'avec Acrobat Reader, et disparaît à l'impression. Cette spécification définit un mécanisme plus léger, inspiré du 2D-Doc français : le **sceau**, un code QR signé, vérifiable avec un téléphone, y compris sur papier, sans certificat.

Sceau
:   Un code QR imprimé dans le document. Il porte des champs du document, un identifiant, l'empreinte des octets du PDF, et la signature de l'émetteur sur l'ensemble.

Émetteur
:   Celui qui scelle, identifié par un **nom de domaine** qu'il contrôle (`assa-azekka.fr`), où il publie sa clé publique.

Champs
:   Les données du document que le vérificateur affiche (numéro, date, destinataire, montant, IBAN), pour que le destinataire les compare à ce qu'il a sous les yeux.

Empreinte des octets
:   Le SHA-256 du fichier PDF, à l'exception d'un emplacement réservé, de taille fixe, où le code QR est écrit après coup.

::: note [Révision du 12 décembre 2026]
La version du 11 décembre hachait le texte extrait du PDF. Une revue adverse a produit des factures et un reçu fiscal falsifiés, visiblement différents, dont l'empreinte du texte était celle de l'original. Cette version hache les octets du fichier ; la section *Pourquoi pas l'empreinte du texte* garde la trace de ces falsifications. La revue a aussi conduit à l'identifiant aléatoire, au format compact, à la validation stricte du domaine, à la vérification lancée depuis markpage.org, à l'isolement de la clé et au journal.
:::

# Le principe

```mermaid
sequenceDiagram
  participant E as Émetteur (trésorier)
  participant D as Domaine de l'émetteur
  participant R as Destinataire
  participant V as markpage.org/v
  E->>D: publie la clé publique (une fois)
  E->>E: rend le PDF, hache ses octets, signe, écrit le code QR
  E->>R: envoie le PDF (ou le papier)
  R->>V: ouvre markpage.org/v, scanne le code depuis la page
  V->>D: lit la clé publique
  V->>R: émetteur assa-azekka.fr, facture 2026-042, 340,00 €, émise il y a 3 jours
  R->>V: dépose le PDF (facultatif)
  V->>R: ce fichier est exactement celui qui a été scellé
```

1. **Une fois** : l'émetteur crée une paire de clés Ed25519, garde la clé privée et publie la clé publique sur son domaine.
2. **À chaque document** : markpage rend le PDF en y réservant un emplacement pour le code QR ; il hache le fichier hors de cet emplacement ; il signe l'empreinte avec les champs, le type, l'heure et un identifiant aléatoire ; puis il écrit le code QR dans l'emplacement.
3. **Au scan** : le destinataire ouvre markpage.org/v et scanne le code depuis la page. Celle-ci lit la clé sur le domaine de l'émetteur, vérifie la signature, et affiche le domaine, puis les champs. Le destinataire compare. C'est la vérification possible sur papier.
4. **Avec le PDF** : le destinataire dépose le fichier sur la même page, qui le hache et compare. Un octet changé, une annotation ajoutée, un réenregistrement : la vérification échoue. C'est la vérification complète.

La confiance repose sur le **domaine** : est authentique ce qui est signé par la clé que publie `assa-azekka.fr`, et, à partir de la phase 2, que le journal de markpage.org a vu publier à temps (section *Le journal*).

# Ce qui est signé

```tsv
Élément	Contenu	Rôle
le type	facture, devis, reçu fiscal, attestation, courrier… (obligatoire)	une facture et un devis aux mêmes champs ne se confondent pas
les champs	au plus 6 paires étiquette et valeur, déclarées par le document	ce que le destinataire compare, y compris sur papier
l'identifiant	16 octets aléatoires, tirés au scellement	nomme ce sceau-là : registre, révocation, journal
l'heure	l'heure du scellement, déclarée par l'émetteur	l'âge du document ; une heure déclarée, que le journal borne (phase 2)
l'empreinte	SHA-256 des octets du PDF, hors de l'emplacement réservé	le fichier entier, avec le PDF en main
```

Le document déclare son type et ses champs dans le front matter ; c'est le modèle (facture, reçu fiscal, attestation) qui les fixe :

```yaml
seal:
  type: facture
  fields:
    Facture: 2026-042
    Date: 11 décembre 2026
    Client: M. Jean Dupont
    Montant: 340,00 €
    IBAN: FR76 3000 4000 0312 3456 7890 143
```

Les étiquettes ont au plus 16 caractères, les valeurs au plus 40 ; les unes et les autres ne contiennent que des lettres, des chiffres, des espaces et la ponctuation courante, sans caractère de contrôle, de mise en forme ou de sens d'écriture, sans emoji ni ✓. Un sceau qui sort de ces bornes est refusé au scellement et à la vérification : un faussaire ne peut pas écrire dans un champ un faux bandeau « authentique ».

Règle pour les modèles : **mettre dans les champs ce qu'on falsifie**. Pour une facture ou un devis, le numéro, le montant et l'IBAN ; pour un reçu fiscal, le donateur, le montant, l'année et l'article du CGI ; pour une attestation, la personne et l'objet.

# L'empreinte des octets

Le code QR fait partie du PDF ; l'empreinte ne peut donc pas porter sur tout le fichier. Comme pour une signature PAdES, on réserve dans le fichier un **emplacement** de taille fixe, exclu de l'empreinte, que le code QR vient remplir après la signature.

```text
 0                     a                         b                    n
 |   octets hachés     |  emplacement (L octets)  |   octets hachés    |
 | … /MarkpageSeal [0 a b n−b] … stream           | endstream … %%EOF  |
```

- **L'emplacement** est le contenu d'un objet graphique (*Form XObject*) que la page dessine à la place réservée au sceau. Ce contenu n'est pas compressé et a une longueur fixe, L = 65 536 octets.
- **Son dictionnaire** porte la clé `/MarkpageSeal` et les quatre bornes `[0 a b n−b]`, écrites sur une largeur fixe ; il précède l'emplacement, donc il est haché. Ces bornes jouent le rôle du `/ByteRange` d'une signature PDF.
- **L'empreinte** est $h = \mathrm{SHA256}(P[0, a) \parallel P[b, n))$.
- **Le contenu de l'emplacement** est entièrement déterminé par l'adresse du sceau $u$ : $C(u)$ est une ligne de commentaire PDF `% markpage-seal <u>`, suivie des tracés du code QR de $u$ (un rectangle par suite de modules noirs d'une même ligne), complétée par des espaces jusqu'à L octets. Le code QR est produit par un encodeur fixé (niveau de correction M, masque choisi par la règle de pénalité de la norme ISO/IEC 18004), donc toujours le même pour la même adresse.

```algorithm "Sceller un document"
Input: la source m, la clé privée k (identifiant kid), le domaine iss
Output: le PDF scellé
(type, f) ← le type et les champs de seal ; vérifier leurs bornes
P ← rendre m ; ajouter l'objet du sceau, son emplacement rempli de L espaces, dessiné à la place réservée
écrire dans P les bornes [0 a b n−b] de l'emplacement
h ← SHA256(P[0, a) ‖ P[b, n))
id ← 16 octets aléatoires
p ← CBOR{v: 1, iss, kid, id, t: maintenant, type, f, h}
s ← Ed25519.sign(k, p)
u ← l'adresse du sceau, faite de p et s
P[a, b) ← C(u)
ajouter (id, t, type, f, h) au registre
return P
```

```algorithm "Vérifier un PDF déposé, pour le sceau u"
Input: les octets P du fichier, l'adresse u lue au scan et déjà vérifiée
Output: le verdict
if /MarkpageSeal n'apparaît pas exactement une fois dans P then « pas un PDF scellé par markpage » end
lire les bornes [0 a b r] ; if b + r ≠ |P| or b − a ≠ L then « fichier modifié après le scellement » end
if P[a, b) ≠ C(u) then « le code de ce fichier n'est pas celui que vous avez scanné » end
if SHA256(P[0, a) ‖ P[b, |P|)) ≠ h then « fichier modifié après le scellement » end
« ce fichier est exactement celui qui a été scellé »
```

Ce que cela donne :

- **Le fichier est lié tout entier** : le texte, mais aussi les polices et leurs tables de correspondance, les positions des glyphes, les couleurs, les images, les liens, les pièces jointes, les formulaires. Un octet changé, une annotation ajoutée, une mise à jour incrémentale (qui allonge le fichier), un réenregistrement par un autre logiciel : la vérification échoue.
- **Le code visible est lié au fichier** : l'emplacement doit être exactement $C(u)$, et $u$ est le sceau qu'on vient de scanner. On ne peut pas recoller dans un fichier le code d'un autre document.
- **La vérification ne lit pas le PDF** : elle cherche une clé, lit quatre nombres, compare des octets et calcule un SHA-256. Pas d'interprète PDF, donc pas de pdf.js exposé à un fichier piégé sur la page de vérification.
- **Le fichier scellé est l'archive** : l'émetteur le range dans le dépôt de ses documents. Un nouveau rendu du même `.md` ne donne pas les mêmes octets ; ce n'est pas un problème, puisqu'on vérifie toujours le fichier envoyé.

# Pourquoi pas l'empreinte du texte

La version du 11 décembre hachait le texte extrait du PDF (dans l'ordre d'écriture, normalisé), pour qu'on vérifie avec `pdftotext` sans dépendre des octets. Trois extracteurs indépendants donnaient bien la même empreinte. Mais dans un PDF, ce qu'on **voit** (des glyphes dessinés à des positions) et ce qu'on **extrait** (le texte Unicode qui leur est associé) sont deux couches indépendantes : on change l'une sans l'autre. La revue adverse a produit, à partir de la facture d'essai et d'un reçu fiscal :

```tsv
Falsification	Ce que voit le destinataire	Empreinte du texte
table de correspondance truquée : le glyphe 9 déclaré comme le caractère 3	« Règlement à 90 jours »	celle de l'original
texte blanc sur blanc	« TVA applicable », le mot « non » effacé	celle de l'original
coupure U+2010 placée devant les totaux, que la normalisation supprime	« ‐240,00 € », lu comme un montant négatif	celle de l'original
glyphes déplacés sur un reçu fiscal	la case cochée passe de l'article 200 (particuliers) à l'article 238 bis (entreprises)	celle de l'original
annotation « zone de texte » (Aperçu, Acrobat)	délai et IBAN changés	celle de l'original pour pdf.js
texte de remplacement (ActualText) mensonger	un 9 dessiné, un 3 extrait	celle de l'original pour Poppler
```

À l'inverse, des documents honnêtes donnaient des empreintes différentes selon l'extracteur : un nom en arabe (Poppler ajoute des marques de sens d'écriture), un emoji, ou la mise en minuscules, qui n'est pas la même en Python et en JavaScript (« ß »). L'empreinte du texte était donc à la fois trop permissive et trop fragile ; aucun filtre (texte caché, annotations) ne refermait les falsifications par glyphes, qu'il faudrait une reconnaissance optique pour déceler. L'empreinte des octets n'a aucun de ces deux défauts.

# Le format

## Le contenu du code QR

Le code QR porte une adresse, pour qu'un appareil photo ordinaire mène à la page de vérification ; les données sont dans le **fragment** (après `#`), que le navigateur n'envoie pas au serveur.

```ebnf
sealUrl = "https://markpage.org/v#", data ;
data = base32 ;
```

`data` est l'encodage base32 (RFC 4648, majuscules, sans remplissage) du payload suivi de sa signature Ed25519 (64 octets). Le payload est une table CBOR (RFC 8949) à clés entières, en encodage déterministe (section 4.2 de la RFC) :

```tsv
Clé	Nom	Type	Contenu
1	v	entier	version du format : 1
2	iss	texte	domaine de l'émetteur (section Le domaine)
3	kid	texte	identifiant de la clé, au plus 16 caractères
4	id	octets	identifiant du sceau, 16 octets aléatoires
5	t	entier	heure du scellement, en secondes depuis 1970 (UTC)
6	type	texte	type du document
7	f	tableau	les champs : paires [étiquette, valeur]
8	h	octets	empreinte des octets du PDF, 32 octets
```

- **Le code QR a deux segments** : le préfixe de l'adresse en mode octet, `data` en mode **alphanumérique**, que l'alphabet base32 permet. Ce mode coûte 5,5 bits par caractère, contre 8 en mode octet : avec CBOR, le code est nettement plus petit qu'avec du JSON en base64url (l'exemple de la version précédente demandait un code de version 17). Un sceau type (5 champs) doit tenir dans une version 15 au niveau M ; l'implémentation le mesurera sur les modèles.
- **L'analyse est stricte** : base32 canonique ; table CBOR déterministe, sans clé inconnue ni répétée, sans données après la signature ; types et longueurs vérifiés avant tout affichage. Un sceau mal formé est refusé, sans affichage partiel.
- **L'algorithme est fixé par la version** : la version 1 est Ed25519 et SHA-256, rien d'autre.

## Le domaine

`iss` est un nom d'hôte, et rien d'autre :

```ebnf
iss = label, { ".", label } ;
label = alnum, [ { alnum | "-" }, alnum ] ;
```

`alnum` est une lettre minuscule ASCII (`a` à `z`) ou un chiffre. Le nom est en minuscules ASCII, au moins deux étiquettes, au plus 253 caractères ; ni port, ni chemin, ni identifiants, ni fragment. Un nom internationalisé s'écrit sous sa forme ASCII (`xn--…`) et s'affiche ainsi, avec un avertissement. La clé se lit à `https://<iss>/.well-known/markpage-seal.json`, sans suivre de redirection vers un autre hôte.

## La clé publiée et la révocation

```json
{
  "format": "markpage-seal-keys",
  "version": 1,
  "issuer": "assa-azekka.fr",
  "name": "Association ASSA-AZEKKA",
  "keys": [
    { "kid": "2026-1", "alg": "Ed25519", "x": "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo", "from": "2026-12-01T00:00:00Z" },
    { "kid": "2025-1", "alg": "Ed25519", "x": "…", "from": "2025-01-15T00:00:00Z", "until": "2026-11-30T23:59:59Z" }
  ],
  "revoked": [
    { "id": "Q2KX7M4W3B5FZJ6TYV8A4D9CQE", "since": "2026-12-20T10:00:00Z", "status": "annulé" }
  ]
}
```

- `issuer` doit être égal au domaine d'où le fichier est lu. `name` est ce que l'émetteur dit de lui-même : le vérificateur l'affiche comme tel (« se présente comme… »).
- `from` et `until` sont des instants UTC ; l'intervalle est fermé. Ils disent quand la clé a servi : une clé retirée normalement garde ses anciens sceaux valides.
- `compromised: true` marque une clé volée. Comme l'heure d'un sceau est déclarée par le signataire, un voleur peut antidater : `until` ne l'arrête pas. Un sceau d'une clé compromise n'est donc accepté que si le journal a vu son identifiant publié avant la compromission (section *Le journal*) ; avant la phase 2, il est refusé.
- **La révocation se fait par identifiant**, pas par empreinte : un identifiant est propre à un sceau et ne dit rien de son contenu. `status` vaut `annulé`, `remplacé` ou `payé` (contre une facture payée qu'on renverrait comme relance) ; la raison détaillée n'est pas publiée.

## Le registre

L'émetteur tient la liste de ce qu'il a scellé : un fichier `seals.jsonl` dans le dépôt de ses documents (`assa-azekka/documents`), une ligne par sceau (identifiant, heure, type, champs, empreinte), et le PDF scellé à côté de sa source. Il en publie la **partie publique**, identifiants et heures seulement, à `https://<iss>/.well-known/markpage-seal-ids.json` : c'est ce que le journal enregistre (phase 2). Les identifiants étant aléatoires, cette liste ne révèle que le rythme des émissions.

# Sceller

**Dans le document.** Le modèle déclare le type et les champs (`seal:`) et réserve la place du code QR par un bloc `seal`, à côté de la signature ou en bas de la dernière page :

````markdown
```seal
```
````

Le bloc réserve un carré pour le code et écrit sa légende : « Vérifier : ouvrez markpage.org/v et scannez ce code — émetteur assa-azekka.fr ». Rendu sans clé (l'aperçu, un brouillon), il montre un cadre gris « document non scellé ».

**Avec le CLI**, en phase 1 :

`markpage seal keygen --issuer assa-azekka.fr`
:   crée la paire de clés : la clé privée chiffrée par une phrase de passe (PKCS#8 chiffré), et le fichier `markpage-seal.json` à publier.

`markpage pdf facture-2026-042.md --seal cle-assa.pem --register seals.jsonl`
:   demande la phrase de passe, rend le PDF, réserve l'emplacement, hache, signe, écrit le code QR, et ajoute la ligne au registre.

`markpage seal verify <fichier.pdf>`
:   lit le sceau dans l'emplacement, le vérifie comme la page de vérification, et vérifie les octets.

**La garde de la clé.** La clé privée n'est jamais dans le magasin de styles, que tous les postes lisent. Une clé « non exportable » dans un navigateur ne se copie pas, mais **tout script de la page peut s'en servir** : une faille de script, une dépendance compromise, une extension, ou un PDF piégé ouvert sur la même origine. D'où :

- **phase 1** : la clé est un fichier chiffré sur le poste du trésorier, déverrouillé à chaque séance par la phrase de passe ; elle ne touche pas le navigateur ;
- **phase 2, dans l'application** : la signature se fait sur une **origine distincte** (par exemple `sign.markpage.org`), qui ne sert qu'à cela : pas de contenu d'utilisateur, pas de script tiers, une politique de sécurité de contenu stricte, aucun PDF reçu n'y est ouvert. L'application lui transmet l'empreinte et les champs ; la page de signature les affiche, puis demande la confirmation et la phrase de passe ;
- **phase 2, dans une action GitHub** : la clé est le secret d'un *environnement protégé* qui exige l'approbation d'un relecteur, sur la seule branche protégée, avec des actions épinglées par leur empreinte de commit. Rien n'est scellé sans un humain.

# Vérifier

```algorithm "Vérifier un sceau scanné"
Input: data, lu dans le code QR
Output: le verdict et ce qu'on affiche
(p, s) ← base32⁻¹(data), coupé 64 octets avant la fin ; analyse stricte de p
if p est mal formé or v ≠ 1 then « sceau illisible » end
if iss ne suit pas la grammaire then « émetteur invalide » end
K ← lire https://iss/.well-known/markpage-seal.json, sans redirection ; if illisible then « clé de l'émetteur introuvable » end
c ← la clé kid de K ; if c manque or t hors de [c.from, c.until] then « clé inconnue ou hors de sa période » end
if c.compromised and non (le journal a vu id avant la compromission) then « clé compromise » end
if non Ed25519.verify(c.x, p, s) then « sceau falsifié » end
if id est dans K.revoked then « document » + status + « depuis » + since end
« authentique » : afficher iss, puis type, f, l'âge (now − t), K.name comme « se présente comme »
```

**Lancer la vérification depuis markpage.org.** Le code mène à markpage.org/v, mais un faussaire peut imprimer un code qui mène à une imitation (`markpaqe.org/v`) qui affiche toujours « authentique ». La parade n'est pas de demander au destinataire de lire l'adresse : la légende du sceau dit d'**ouvrir markpage.org/v soi-même** et de scanner depuis la page, avec la caméra du téléphone. La page ne lit alors que `data`, quelle que soit l'adresse inscrite dans le code. Un raccourci sur l'écran d'accueil, puis une application, rendent ce geste naturel.

**Ce que la page affiche, et dans quel ordre :**

1. le **domaine** de l'émetteur, en grand, entier, jamais tronqué, son domaine enregistrable en gras (pour qu'on ne lise pas `assa-azekka.fr` dans `assa-azekka.fr.exemple.net` coupé à l'écran) ; un avertissement la première fois que ce domaine est vu sur cet appareil ;
2. le **type** et l'**âge** du document (« facture émise il y a 3 jours, selon l'émetteur ») ; à partir de la phase 2, « vue par le journal le … » ;
3. les **champs**, dans un cadre qui dit qu'ils viennent de l'émetteur ;
4. le **nom** que l'émetteur se donne, présenté comme tel ;
5. une **confirmation active** du champ le plus sensible : « tapez les 4 derniers caractères de l'IBAN que vous lisez sur le document ». Comparer 27 caractères à l'œil sur un téléphone n'est pas fiable ; recopier les derniers l'est davantage.

**Avec le PDF.** La même page accepte qu'on y dépose le fichier, qui ne quitte pas le navigateur, et applique l'algorithme de la section *L'empreinte des octets*. Le verdict « ce fichier est exactement celui qui a été scellé » couvre tout ce que le fichier affiche et contient.

`markpage seal verify` fait de même en ligne de commande ; avec `--offline` et un fichier de clés local, sans réseau, en le disant (« révocations non vérifiées »).

# Le journal

Sans tiers, deux attaques restent ouvertes : le **voleur de clé** antidate ses sceaux, et **qui prend le contrôle du domaine** (site piraté, prestataire, domaine expiré racheté, compte GitHub repris) publie une clé nouvelle, datée d'avant, et forge tout l'historique de l'association. Le journal les ferme, en phase 2.

- **Ce qu'il est** : un dépôt Git public tenu par markpage.org, en ajout seul. Une action le met à jour chaque jour : pour chaque émetteur inscrit, elle lit `markpage-seal.json` et `markpage-seal-ids.json` et consigne chaque **clé** et chaque **identifiant** nouveaux avec la date où elle les a vus pour la première fois. L'historique Git, répliqué par quiconque le clone, rend une réécriture visible.
- **Ce que le vérificateur en tire** : il refuse un sceau dont la clé a été vue par le journal *après* l'heure du sceau, et affiche « clé publiée depuis le … ». Un domaine repris ne peut plus antidater.
- **Après un vol** : un sceau d'une clé compromise n'est accepté que si son identifiant a été vu par le journal avant la date de compromission. L'heure vue par le journal est un horodatage tiers, que le voleur ne contrôle pas.
- **L'alerte** : l'émetteur est prévenu (un ticket dans son dépôt, un courriel) quand sa clé change ou qu'un identifiant inconnu de son registre apparaît.
- **Ses limites** : une résolution d'un jour ; un émetteur doit s'inscrire ; le journal est un service, même minimal, qu'il faut tenir.

# Ce que le sceau garantit, et ce qu'il ne garantit pas

Au scan, le sceau garantit que **le détenteur de la clé publiée par ce domaine a émis ces champs**, pour ce type de document ; PDF en main, que **ce fichier est, octet pour octet, celui qu'il a scellé**. Les risques restants :

```tsv
Risque	Ce qui se passe	Parade
un domaine ressemblant	le faussaire publie sa clé sur assa-azekka-asso.fr ; son sceau se vérifie	le domaine affiché en premier, entier, en gras ; l'avertissement de premier contact ; les partenaires connaissent le vrai domaine. Risque résiduel : l'inattention
un faux vérificateur	le code mène à une imitation de markpage.org	ouvrir markpage.org/v soi-même et scanner depuis la page (légende du sceau). Risque résiduel : qui suit le lien du code
un document papier altéré	une ligne changée hors des champs, sur papier	non décelable sans le PDF ; d'où des champs bien choisis
un sceau recopié	le sceau d'une vraie facture collé sur une fausse	au scan : les champs ne correspondent plus ; PDF en main : les octets
une facture déjà payée renvoyée	une relance frauduleuse d'une vraie facture	l'âge affiché ; le statut payé ou annulé publié par l'émetteur
le vol de la clé	le voleur scelle et antidate	la phrase de passe ; la clé déclarée compromise ; le journal (phase 2) n'accepte que les sceaux vus avant
le domaine compromis ou racheté	une clé nouvelle, antidatée	le journal (phase 2) : la clé est datée par sa première apparition ; l'alerte à l'émetteur
le domaine indisponible	le site de l'émetteur est en panne	la vérification échoue (« clé introuvable ») ; une copie des clés dans le journal (phase 2)
la signature dans le navigateur détournée	un script de la page fait signer autre chose	pas de clé dans le navigateur en phase 1 ; une origine dédiée en phase 2
```

Le sceau n'a pas de statut juridique propre : ce n'est pas un cachet électronique au sens d'eIDAS. C'est une preuve technique, qui s'ajoute au document sans en changer la nature.

# Vie privée

- **markpage.org ne reçoit pas les données du sceau** : elles sont dans le fragment de l'adresse, que le navigateur n'envoie pas. La page de vérification n'a ni statistiques ni script tiers.
- **L'émetteur voit chaque vérification** (l'adresse IP du destinataire et l'heure) quand la page lit sa clé. Une copie des clés dans le journal (phase 2) permet de ne plus l'interroger.
- **Les données du sceau restent sur l'appareil du destinataire** : dans l'historique du navigateur, puisque le fragment fait partie de l'adresse, et dans celui de l'application qui a lu le code, si ce n'est pas la page de markpage.org. Scanner depuis la page l'évite en partie : elle ne met pas les données dans l'adresse.
- **Ce qui est publié** : des identifiants aléatoires et des heures (le rythme des émissions), et le statut des documents révoqués ; jamais leur contenu.

# Le sceau et la signature PAdES

```tsv
	Sceau (code QR signé)	Signature PAdES
Certificat	aucun : la confiance vient du domaine et du journal	acheté auprès d'une autorité reconnue
Vérification	n'importe quel téléphone, depuis markpage.org/v	Acrobat Reader, ou l'outil DSS de la Commission européenne
Sur papier	oui, pour les champs	non
PDF en main	les octets du fichier, hors de l'emplacement du code	les octets du fichier, hors de l'emplacement de la signature
Valeur juridique	preuve technique	cachet électronique avancé ou qualifié (eIDAS)
Coût	nul	le certificat, chaque année
```

Les deux reposent sur le même principe pour le fichier : une empreinte de tous les octets sauf un emplacement réservé. Les combiner sur un même PDF n'est pas immédiat : une signature PAdES ajoutée après le sceau est une mise à jour incrémentale, que la vérification du sceau refuse ; les faire en une seule passe est un point ouvert.

Ni l'un ni l'autre ne fait d'une facture une **facture électronique** au sens de la réforme française (Factur-X, UBL ou CII, transmise par une plateforme agréée), obligatoire pour les assujettis à la TVA ; une association non assujettie n'y est pas soumise.

# Décisions et points ouverts

Décisions :

```tsv
Question	Décision	Raison
L'identité de l'émetteur	son nom de domaine, à la grammaire stricte	pas d'autorité de certification ; un domaine se connaît
L'empreinte	SHA-256 des octets du PDF, hors d'un emplacement réservé de taille fixe	le fichier entier est lié ; l'empreinte du texte laissait passer des faux
Le code dans le fichier	l'emplacement contient exactement C(u), déterminé par le sceau	on ne recolle pas le code d'un autre document
Le format	CBOR déterministe en base32, en mode alphanumérique ; Ed25519	un code plus petit ; une analyse stricte ; un seul algorithme
Ce qui est signé	type, champs bornés, identifiant aléatoire, heure, empreinte	le type et l'identifiant ferment les confusions et permettent la révocation
La révocation	par identifiant, avec un statut (annulé, remplacé, payé)	propre à un sceau ; ne révèle pas le contenu
La vérification	ouverte depuis markpage.org/v, scan dans la page ; domaine d'abord ; confirmation active du champ sensible	contre les faux vérificateurs et les comparaisons hâtives
La garde de la clé	un fichier chiffré en phase 1 ; une origine dédiée ou un environnement protégé en phase 2	une clé utilisable par un script est une clé prêtée
Le temps	l'heure est déclarée ; le journal la borne	un signataire peut antidater, un tiers non
```

Points ouverts :

- **Le nom.** « Sceau » (`seal`), ou « cachet », que eIDAS emploie déjà.
- **La taille du code** : à mesurer sur les modèles réels ; si un sceau type dépasse la version 15, réduire les champs ou abréger les étiquettes par type de document.
- **Le journal** : son hébergement (un dépôt de l'organisation GRAME), l'inscription des émetteurs, sa réplication par des tiers.
- **Sceau et PAdES dans le même fichier** : l'ordre des deux, ou une passe unique.
- **Une application de vérification**, qui lit le code elle-même et retient les émetteurs déjà vus.

# Phases

```tsv
Phase	Contenu	Ce qu'on peut faire ensuite
1. Sceller et vérifier	le bloc seal, le type et les champs bornés ; l'emplacement réservé et l'empreinte des octets ; CBOR, base32, l'identifiant ; markpage seal keygen, pdf --seal --register, seal verify ; la page markpage.org/v avec le scan dans la page, la confirmation active et le dépôt du PDF ; la grammaire du domaine ; le fichier de clés, la révocation par identifiant	une association scelle depuis le CLI ; n'importe qui vérifie avec un téléphone, et le fichier entier avec le PDF
2. Le journal et la signature hors du CLI	le journal public des clés et des identifiants, l'alerte à l'émetteur, la copie des clés ; la clé compromise ; la signature sur une origine dédiée ; l'action GitHub en environnement protégé	l'antidatage et le domaine repris sont fermés ; le trésorier scelle depuis markpage.org ou par une action relue
3. PAdES	la signature du PDF avec un certificat, et sa combinaison avec le sceau	un cachet électronique au sens d'eIDAS, pour qui en a besoin
```
