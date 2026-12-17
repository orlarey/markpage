---
title: Les magasins de styles
subtitle: Publier des styles markpage dans un dépôt GitHub, et s'y abonner
author: Yann Orlarey
organization: EMERAUDE (GRAME/INRIA/INSA)
date: 11 décembre 2026
document-style: article-a4
language: fr
---

::: toc+
- **Objet** — séparer les styles du moteur, pour qu'un designer les publie et qu'une organisation s'y abonne.
- **La thèse** — un magasin de styles est un dépôt GitHub de disposition convenue, et les styles intégrés sont le premier magasin.
- **Ce qui existe** — le fichier de style, la bibliothèque de styles, et ce qui leur manque.
- **Le dépôt** — sa disposition, son manifeste, son index.
  - **La disposition** — un dossier par style et par modèle, les ressources et les polices à part.
  - **Le manifeste** — l'identité du magasin et le format de ses fichiers.
  - **L'index** — un cache dérivé, vérifié par l'empreinte de chaque fichier.
- **Ce qu'un magasin distribue** — des styles, des modèles, des ressources, des polices.
- **Désigner un style** — le nom qualifié, la résolution, la version.
  - **Le nom qualifié** — le magasin, le style, et la version s'il le faut.
  - **La résolution** — de la valeur de document-style au style appliqué.
  - **La version** — suivre le magasin, ou figer une étiquette.
- **Lire** — un magasin privé avec un jeton en lecture, un magasin public sans compte, puis hors ligne.
- **Dans l'application, l'extension et le CLI** — ce que voit chacun.
- **Publier** — à la main et par le CLI d'abord, depuis l'éditeur de style ensuite.
- **Sécurité** — un style est une donnée, validée avant usage.
- **Limites** — ce que GitHub impose.
- **Un cas : l'association ASSA-AZEKKA** — un magasin privé pour le papier à en-tête, les devis, les factures et les rapports.
- **Décisions et points ouverts**
- **Phases**
:::

# Objet

Aujourd'hui, un style markpage vit soit dans markpage, soit dans le navigateur de celui qui l'a importé. Les styles intégrés (`note-a4`, `article-a4`, `rapport-a4`, `lettre-a4`…) changent avec chaque version de markpage ; un style fait par quelqu'un d'autre s'importe d'un fichier, à la main, dans chaque navigateur, et un document qui le nomme retombe sur `note-a4` partout ailleurs.

Il manque donc un moyen de **diffuser** des styles. Le cas type est celui d'un designer qui prépare pour une entreprise une famille de styles (une lettre, une facture, un rapport, une présentation, aux couleurs et aux polices de la maison) : il doit pouvoir les publier en un lieu, les faire évoluer, et chaque employé doit les retrouver dans markpage, dans l'extension VS Code et dans le CLI, sans rien importer à la main.

Cette spécification sépare le **moteur** (markpage.org, l'extension, le CLI) du **contenu stylistique**, rangé dans des dépôts GitHub auxquels on s'**abonne**. Elle transpose à markpage le mécanisme des magasins de faustmodular (`STORE-SPEC.md` et `LIBRARY-REPO-SPEC.md` du dépôt `orlarey/faustmodular`), et s'appuie sur le format de fichier de style déjà défini (`STYLE-EDITOR-SPEC.md`, section *Identité & distribution* ; `STYLE-ALIGNMENT.md`).

Magasin de styles
:   Un dépôt GitHub qui contient un manifeste `markpage-store.json` à sa racine, et des styles, des modèles et leurs ressources dans une disposition convenue.

Style
:   Un fichier de style compilé, `<clé>.mpstyle.json` : le style plat que markpage applique, avec son identité (nom, auteur, version, date).

Modèle
:   Un document markpage de départ (une facture, une lettre à en-tête) qui nomme son style et porte ses ressources : on crée un document à partir de lui.

Ressource
:   Un fichier qu'un modèle emploie : un logo, une signature, une image de fond.

Nom qualifié
:   La désignation d'un style d'un magasin dans un document : `propriétaire/dépôt/clé`, éventuellement suivie de `@version`.

Suivre un magasin
:   S'y abonner : ses styles apparaissent dans le menu Style, ses modèles dans *Nouveau document*, et ses mises à jour sont signalées.

# La thèse

**Un magasin de styles est un dépôt GitHub de disposition convenue.** markpage lui parle directement, depuis le navigateur, sans serveur : c'est fidèle à ce qu'est markpage, une application statique dont les données restent chez l'utilisateur, et c'est déjà ainsi que fonctionne la synchronisation des documents (`GITHUB-SYNC-SPEC.md`). Trois conséquences :

- **Deux cycles de vie.** Un designer publie et corrige ses styles sans attendre une version de markpage ; markpage évolue sans toucher aux styles. Ce qui les lie est un contrat écrit : le format du fichier de style, versionné.
- **Un seul mécanisme.** Les styles intégrés deviennent le premier magasin, toujours présent, épinglé par chaque version de markpage, comme la bibliothèque de faustmodular (`LIBRARY-REPO-SPEC.md`). Ils se lisent, se cherchent et se mettent à jour comme les autres.
- **Trois clients, un contenu.** L'application, l'extension VS Code et le CLI résolvent le même nom de style vers le même fichier, ce qui n'est pas le cas aujourd'hui pour un style importé.

```mermaid
flowchart LR
  A["Éditeur de style<br/>(le designer)"] -->|.mpstyle.json<br/>.mpstyle-src.json| B["Dépôt GitHub<br/>acme-sa/styles"]
  B -->|markpage store build| B
  B -->|lecture sans compte| C["markpage.org"]
  B -->|lecture sans compte| D["Extension VS Code"]
  B -->|lecture sans compte| E["CLI"]
  C --> F["Documents de l'entreprise<br/>document-style: acme-sa/styles/facture-a4"]
  D --> F
  E --> F
```

# Ce qui existe

**Le fichier de style.** L'éditeur de style (`STYLE-EDITOR-SPEC.md`) et la bibliothèque (`src/style-library.ts`) s'accordent sur un format JSON :

```json
{
  "markpage-style-file": 1,
  "name": "Facture A4",
  "key": "facture-a4",
  "author": "Studio Dupont",
  "version": "1.2.0",
  "date": "2026-12-11",
  "style": { "pageSize": "A4", "fonts": { "headings": "Inter", "body": "Source Serif 4", "code": "IBM Plex Mono" }, "…": "…" }
}
```

`style` est le style plat (`FUNDAMENTAL_STYLE` : géométrie de page, polices, couleurs, numérotation, appareil courant…), sans aucune ressource : il ne nomme ni image ni fichier. L'identité (`name`, `key`, `author`, `version`, `date`) est dans le conteneur. L'éditeur de style produit aussi un fichier *source*, `<clé>.mpstyle-src.json`, que le designer garde pour reprendre l'édition ; on diffuse le compilé.

**La bibliothèque.** Un document nomme son style par `document-style:`. La bibliothèque cherche ce nom, sans tenir compte de la casse, parmi les styles importés par l'utilisateur (gardés dans le `localStorage` du navigateur) puis parmi les onze styles intégrés (`src/assets/builtin-styles.json`). Un nom inconnu donne `note-a4` et un avertissement. L'extension VS Code emploie la même bibliothèque, sans styles importés ; le CLI, les seuls styles intégrés.

**Ce qui manque**, et que cette spécification apporte :

1. un lieu de publication, partagé, versionné ;
2. une façon de nommer, dans un document, un style qui n'est ni intégré ni importé, et qui se résolve partout ;
3. la distribution de ce qui accompagne un style d'entreprise et qu'un style ne contient pas : le logo du papier à en-tête, la signature, les polices de la maison.

::: note [Le choix assumé, revu]
`src/style-library.ts` assume qu'un document partagé qui nomme un style inconnu retombe sur le style par défaut : le style n'est pas embarqué dans le document, par simplicité. Le nom qualifié garde ce choix (le style reste hors du document) et lève son inconvénient : le nom suffit à retrouver le style, chez n'importe qui.
:::

# Le dépôt

## La disposition

Un magasin est un dépôt GitHub, public ou privé, qui contient `markpage-store.json` à sa racine, sur sa branche par défaut. Un **dépôt modèle**, `markpage-store-template`, donne la disposition, un `README.md`, le manifeste à remplir et une action GitHub qui refait l'index à chaque poussée : on crée son magasin en un clic (*Use this template*).

```tree
acme-styles/
  markpage-store.json — le manifeste
  index.json — l'index, dérivé, refait à chaque publication
  styles/
    facture-a4/
      facture-a4.mpstyle.json — le style compilé, celui qu'on applique
      facture-a4.mpstyle-src.json — la source de l'éditeur de style (facultative)
      preview.png — la vignette (facultative, faite par le CLI)
      README.md — sa présentation (facultative)
    lettre-a4/
      lettre-a4.mpstyle.json
  templates/
    facture/
      facture.md — un modèle : un document qui nomme son style
      preview.png
    lettre/
      lettre.md
  assets/
    logo-acme.svg — les ressources communes aux modèles
    signature-direction.png
  fonts/
    AcmeSans-Regular.woff2 — les polices propres au magasin
    AcmeSans-Bold.woff2
    OFL.txt — leur licence
```

- **Un dossier par style et par modèle** : il peut porter une présentation et une vignette, que GitHub affiche. Le nom du dossier est la clé du style (le `key` de son fichier) ou le nom du modèle, réduit aux minuscules, chiffres et `-` ; il est unique dans `styles/` et dans `templates/`.
- **La clé est l'identité du style dans le magasin.** Le chemin du fichier en découle, et le nom qualifié la reprend.
- **Les ressources et les polices sont à part**, partagées par les modèles et les styles du magasin, et désignées par leur chemin dans le dépôt.
- Rien n'interdit d'autres fichiers (un `README.md` général, une licence) : markpage les ignore.

## Le manifeste

```json
{
  "format": "markpage-store",
  "version": 1,
  "name": "Identité Acme",
  "description": "Lettre, facture, rapport et présentation aux couleurs d'Acme SA",
  "author": "Studio Dupont pour Acme SA",
  "license": "CC-BY-4.0",
  "language": "fr",
  "style-format": 1,
  "fonts": [
    { "family": "Acme Sans", "files": { "400": "fonts/AcmeSans-Regular.woff2", "700": "fonts/AcmeSans-Bold.woff2" }, "license": "OFL-1.1" }
  ]
}
```

`style-format` est la version du fichier de style (`markpage-style-file`) que les styles du magasin emploient : markpage refuse un magasin dont le format est plus récent que celui qu'il connaît, et le dit, au lieu d'appliquer un style à moitié compris. `license` est la licence par défaut des styles et des modèles (un identifiant SPDX). `fonts` déclare les polices propres au magasin (section *Ce qu'un magasin distribue*).

## L'index

L'index décrit le contenu du magasin, pour qu'on le parcoure et qu'on y cherche sans lire chaque fichier. Comme dans fauststore, il est **dérivé** (le CLI le refait, section *Publier*) et c'est un **cache vérifié** : chaque entrée porte l'empreinte git de son fichier (`sha`, le *blob*), et un lecteur ne garde une entrée que si le fichier du dépôt a toujours cette empreinte ; il lit les autres. Un style corrigé à la main sur GitHub n'est donc jamais caché par un index en retard.

```json
{
  "format": "markpage-store-index",
  "version": 1,
  "updated": "2026-12-11T10:00:00Z",
  "styles": [
    {
      "path": "styles/facture-a4/facture-a4.mpstyle.json",
      "key": "facture-a4",
      "name": "Facture A4",
      "family": "facture",
      "author": "Studio Dupont",
      "version": "1.2.0",
      "date": "2026-12-11",
      "summary": "Facture A4, en-tête au logo, pied de page légal",
      "preview": "styles/facture-a4/preview.png",
      "fonts": ["Acme Sans", "Source Serif 4"],
      "sha": "3b18e512dba79e4c8300dd08aeb37f8e728b8dad",
      "versions": [
        { "version": "1.1.0", "commit": "a3f9c27", "date": "2026-11-20" }
      ]
    }
  ],
  "templates": [
    {
      "path": "templates/facture/facture.md",
      "name": "Facture",
      "style": "facture-a4",
      "assets": ["assets/logo-acme.svg"],
      "preview": "templates/facture/preview.png",
      "sha": "8f22aa96883b8e877786d948acb9cc673cd52ce2"
    }
  ]
}
```

- `family` range le style dans la galerie : `note`, `article`, `rapport`, `livre`, `lettre`, `facture`, `presentation`, ou une autre valeur, rangée dans *Autres*.
- `versions` : les versions précédentes du style, de la plus récente à la plus ancienne, en ajout seul, avec le commit qui les contient ; l'historique git les garde aussi.
- `assets` d'un modèle : les ressources qu'il emploie, pour les copier avec lui.

# Ce qu'un magasin distribue

**Des styles.** Le fichier compilé, tel que l'éditeur de style le produit, sans changement de format. La source est facultative : la publier permet à un autre designer de reprendre le style dans l'éditeur de style.

**Des modèles.** Un style ne contient pas de ressource, et ne doit pas en contenir pour rester une donnée plate (section *Sécurité*). Or le papier à en-tête d'une entreprise est d'abord un logo, une adresse, une mention légale, une signature : dans markpage, ce sont des blocs du document (`sender`, `recipient`, `signature`, `::: background`, et les bandes `header` et `footer`). Un magasin distribue donc aussi des **documents modèles**. Une facture modèle nomme son style par son nom qualifié, place le logo dans l'expéditeur, laisse des champs à remplir :

````markdown
---
title: Facture
document-style: acme-sa/styles/facture-a4@v3
language: fr
---

```sender
![Acme](../../assets/logo-acme.svg)
Acme SA — 12 rue des Forges — 69007 Lyon
```

```recipient
{Nom du client}
{Adresse}
```
````

*Nouveau document ▸ Depuis un modèle…* copie le modèle et ses ressources : dans l'application, les ressources entrent dans le magasin d'images du document (`img://`) ; dans VS Code et le CLI, elles sont copiées à côté du fichier créé, et les chemins réécrits. Le document créé appartient à l'utilisateur : c'est un document ordinaire, qui ne garde aucun lien avec le modèle, et dont on modifie le logo ou l'adresse comme le reste. Il est figé avec le style que le modèle nomme (section *La version*) ; un nouveau courrier, créé depuis le modèle à jour, aura le papier à en-tête à jour.

::: note [Pourquoi deux objets]
Le style fixe l'**apparence** (page, polices, couleurs, appareil courant) ; on le nomme, et le document peut le suivre. Le modèle fixe un **contenu de départ** (logo, adresse, mentions, champs) ; on le copie, et la copie appartient à l'utilisateur. Qu'un courrier déjà écrit garde le papier à en-tête de sa date est voulu : c'est un document daté. Le découpage permet aussi au style de rester une donnée plate, sans ressource, donc sûre à suivre (section *Sécurité*).
:::

**Des ressources.** Les fichiers de `assets/`, désignés par les modèles par un chemin relatif. Formats admis : SVG, PNG, JPEG, WebP, et PDF pour un fond de page (`::: background`).

**Des polices.** Un style nomme ses polices par leur famille. Aujourd'hui, une famille est soit dans le catalogue de Google Fonts livré avec markpage, soit ajoutée par une adresse `fonts.googleapis.com` (`customFonts`). Un magasin ajoute une troisième source : les fichiers WOFF2 déclarés dans son manifeste, lus depuis le dépôt. Une famille déclarée par le magasin l'emporte, pour les styles de ce magasin, sur une famille du même nom du catalogue. La licence déclarée est affichée avec le style : c'est au designer de ne publier que des polices qu'il a le droit de diffuser et d'incorporer dans un PDF.

# Désigner un style

## Le nom qualifié

Un document désigne un style d'un magasin par son **nom qualifié**, dans la clé qu'il emploie déjà :

```yaml
document-style: acme-sa/styles/facture-a4@v3
```

```ebnf
reference = qualified | short ;
qualified = owner, "/", repository, "/", key, [ "@", ref ] ;
short = key ;
ref = tag | branch | commit ;
```

- `owner/repository` est le dépôt GitHub du magasin ; `key`, la clé du style dans ce magasin ; `ref`, une étiquette, une branche ou un commit du dépôt.
- Une clé ne contient pas de `/` (c'est un *slug*) : un nom avec deux `/` est qualifié, un nom sans `/` est court, sans ambiguïté. Les noms courts d'aujourd'hui (`note-a4`, un style importé) restent valides.
- `@ref` porte sur le **dépôt**, pas sur le style : `facture-a4@v3` est le style `facture-a4` tel qu'il est dans l'étiquette `v3` du magasin. La version propre du style (`version` de son fichier) est affichée, mais ne sert pas à le désigner.
- Le nom qualifié rend le document **autonome** : il se rend à l'identique chez quelqu'un qui ne suit pas le magasin.

## La résolution

```algorithm "Résoudre la valeur de document-style"
Input: n, la valeur de document-style
Output: le style appliqué, et un avertissement éventuel
if n est qualifié, de la forme p/d/k ou p/d/k@r then
  if (p/d, r, k) est dans le cache local then return ce style end
  if le magasin p/d n'est ni suivi ni déjà permis then demander la permission de le lire (une fois par magasin) end
  lire le style k du magasin p/d, à r (la branche par défaut sans r)
  if lu then garder en cache par (p/d, commit, k) ; return ce style end
  return le dernier style en cache pour (p/d, k), sinon le style par défaut, avec un avertissement
end
chercher n parmi les styles importés, puis intégrés, puis ceux des magasins suivis
if un style trouvé then return le premier trouvé, avec un avertissement s'il y en a plusieurs end
return le style par défaut, avec l'avertissement « style inconnu »
```

- **Un nom court reste local.** Il trouve un style importé, intégré, ou d'un magasin suivi ; `markpage check` signale un nom court qui désigne un style de magasin (« pour partager ce document, employez le nom qualifié ») et propose le nom qualifié.
- **Un magasin suivi ne masque jamais un style intégré** : `note-a4` reste `note-a4`. Un style importé le peut, comme aujourd'hui, parce que c'est le choix explicite de l'utilisateur.
- **La résolution devient asynchrone.** Aujourd'hui `resolveDocumentSettings` est synchrone ; avec un nom qualifié, le style doit être lu avant le rendu. Le rendu attend donc la lecture du front matter et du style, puis rend ; un style déjà en cache se résout sans attente.

## La version

Deux usages, deux réglages :

Suivre le magasin — *sans `@ref`*
:   Le style suit la branche par défaut. Le document se rend avec la dernière version publiée ; markpage vérifie au plus une fois par jour, et à l'ouverture d'un document, que le fichier n'a pas changé (par l'empreinte de l'index), et le relit sinon. C'est l'usage courant : une correction du designer atteint tous les documents.

Figer — *avec `@étiquette` ou `@commit`*
:   Le style est celui de cette version, pour toujours ; il se garde en cache sans jamais être relu. C'est l'usage d'un document qu'on archive ou qu'on doit pouvoir rendre à l'identique dans un an : une facture, un contrat, un rapport remis. **Un modèle nomme son style avec une étiquette** : un document créé depuis un modèle est donc figé tout entier, contenu et style, et reste cohérent. Sans étiquette, un ancien courrier rendu de nouveau mêlerait le style d'aujourd'hui et le logo d'hier. `markpage store check` refuse un modèle dont le style n'est pas figé.

Un magasin publie ses versions par étiquettes (`v1`, `v2`…). Le menu Style signale qu'une version plus récente existe pour un style figé ; il ne change jamais un document de lui-même. Le PDF produit garde la provenance de son style (le nom qualifié et le commit) dans ses métadonnées, et `markpage check` l'affiche.

# Lire

**Public ou privé.** Un magasin peut être public ou privé, mais **le magasin d'une organisation est privé par défaut**. Son contenu n'est pas secret au sens strict (le SIRET est public, le logo figure sur chaque courrier), mais un magasin public donnerait à quiconque, avec le même outil et en quelques minutes, le moyen de produire un courrier ou une facture indiscernable des vrais : le style exact, les polices, les modèles avec leurs mentions, le logo en fichier source. Le dépôt privé ne rend pas la contrefaçon impossible (un PDF reçu montre la mise en page et contient le logo) ; il cesse de la faciliter. Ce qu'on diffuse, ce sont des PDF. Un magasin public reste le bon choix pour des styles qu'on veut partager : ceux d'un designer, d'une communauté, les styles intégrés.

**Un magasin privé** se lit par l'API de GitHub (`GET /repos/<dépôt>/contents/<chemin>` et l'arborescence), avec un **jeton en lecture seule** propre à ce magasin (section *Sécurité*). Avec un jeton, l'API accorde 5 000 requêtes par heure, ce qui suffit largement, et l'index évite de les dépenser.

Lire un magasin public ne demande **aucun compte** :

1. `https://raw.githubusercontent.com/<propriétaire>/<dépôt>/<ref>/markpage-store.json` : le manifeste (`HEAD` pour la branche par défaut) ;
2. `…/<ref>/index.json` : l'index ;
3. les fichiers à la demande : un style quand un document le nomme ou qu'on le choisit, une police quand un style l'emploie, un modèle et ses ressources quand on crée un document.

`raw.githubusercontent.com` accepte les requêtes d'une autre origine (CORS) et n'est pas soumis à la limite de l'API (60 requêtes par heure sans compte). Il garde les fichiers en cache quelques minutes : une publication se voit avec ce retard.

**L'arborescence**, en un appel (`GET /repos/<dépôt>/git/trees/<ref>?recursive=1`), donne les fichiers et leurs empreintes : markpage garde les entrées de l'index dont le fichier n'a pas changé, lit les autres, et refait l'index s'il manque. Un magasin peut donc être tenu sans aucun outil markpage. Si l'API ne répond pas, l'index sert seul. Résoudre une étiquette en commit demande aussi l'API (`GET /repos/<dépôt>/commits/<ref>`).

**Le cache.** Ce qui est lu se garde par empreinte : dans l'application, dans IndexedDB ; dans l'extension, dans son stockage global ; dans le CLI, sous `~/.cache/markpage/stores/<propriétaire>/<dépôt>/`. Un style figé ne se relit jamais ; un magasin déjà parcouru reste consultable hors ligne.

# Dans l'application, l'extension et le CLI

```tsv
Client	Suivre un magasin	Choisir un style	Résoudre un nom qualifié	Créer depuis un modèle
markpage.org	Style ▸ Magasins de styles… : ajouter par propriétaire/dépôt ou par l'adresse GitHub ; la liste, avec nom, auteur, licence, mises à jour ; retirer	la galerie du menu Style, rangée par magasin puis par famille, avec les vignettes ; choisir écrit le nom qualifié dans le front matter	automatique pour un magasin suivi ; pour un autre, une demande de permission, une fois par magasin	Nouveau document ▸ Depuis un modèle…
Extension VS Code	le réglage markpage.styleStores, liste de propriétaire/dépôt	la complétion de document-style dans le front matter, avec les styles des magasins suivis	automatique ; le réglage markpage.styleStores.offline l'interdit	la commande markpage : nouveau document depuis un modèle
CLI	l'option --store propriétaire/dépôt, répétable, ou la variable MARKPAGE_STORES	—	automatique ; --offline n'emploie que le cache, --refresh relit tout	markpage new --template propriétaire/dépôt/modèle fichier.md
```

- **Les styles intégrés** apparaissent dans tous les clients comme le premier magasin, sans qu'on le suive : on ne peut pas le retirer.
- **Un lien de partage** de markpage.org peut nommer un magasin à suivre (`?store=acme-sa/styles`). Pour un magasin privé, le lien ouvre la demande du jeton ; **le jeton ne figure jamais dans le lien**, qui resterait dans l'historique du navigateur et dans les messages où on l'a collé.
- **Un jeton par magasin.** Le jeton d'un magasin privé est rangé avec lui (*Magasins de styles… ▸ Jeton*), à côté du jeton de la synchronisation des documents, qui est distinct ; dans l'extension, dans son stockage de secrets ; dans le CLI, dans la variable `MARKPAGE_STORE_TOKEN` (ou `MARKPAGE_STORE_TOKEN_<PROPRIÉTAIRE>_<DÉPÔT>` s'il y en a plusieurs).
- **Le CLI en intégration continue** lit un magasin privé avec la même variable, et n'envoie ce jeton qu'à `api.github.com`.
- **`AI-AUTHORING.md`** change en conséquence : un document partagé nomme un style intégré **ou un style de magasin par son nom qualifié**.

# Publier

**À la main, d'abord.** Le designer exporte de l'éditeur de style le compilé et la source, les dépose dans `styles/<clé>/`, et pousse. L'action GitHub du dépôt modèle refait l'index ; sans elle, markpage le refait à la lecture.

**Par le CLI.** Deux commandes servent à tenir un magasin, en local ou dans l'action GitHub :

`markpage store build <dossier>`
:   refait `index.json` à partir des fichiers ; fait la vignette de chaque style (la première page d'un document témoin, toujours le même, rendu avec ce style) et de chaque modèle (sa première page) ; ajoute aux `versions` d'un style la version précédente quand son fichier a changé.

`markpage store check <dossier>`
:   vérifie le manifeste ; que chaque style se lit, se valide (section *Sécurité*) et emploie un format connu ; que ses polices sont déclarées ou dans le catalogue ; que chaque modèle nomme un style du magasin, figé par une étiquette, et que ses ressources existent ; puis passe chaque modèle à `markpage check` (pagination et conservation du contenu).

**Depuis l'éditeur de style, ensuite.** *Publier dans un magasin…* écrit le compilé, la source et la vignette en **un seul commit**, par l'API Git de GitHub, comme fauststore (`STORE-SPEC.md`, *Le commit*) : la branche, les blobs, l'arbre, le commit, la branche avancée sans forcer, et tout recommencé si elle a bougé entre-temps. Il faut un jeton à droits limités, pour le seul dépôt du magasin, avec la permission *Contents : lecture et écriture* ; markpage sait déjà le demander et le vérifier pour la synchronisation des documents (Réglages ▸ GitHub). Publier une nouvelle version d'un style existant propose de poser une étiquette.

**Découvrir.** Un magasin public porte le *topic* GitHub `markpage-styles` (le dépôt modèle l'a déjà). markpage les liste par `GET /search/repositories?q=topic:markpage-styles` (sans compte : 10 requêtes par minute), avec leur nom, leur description et leurs étoiles.

# Sécurité

**Un style est une donnée, jamais du code.** C'est la propriété qui permet de suivre le magasin de quelqu'un d'autre sans risque, et le format ne doit pas la perdre :

- **Le fichier de style est validé avant usage**, contre le schéma de `FUNDAMENTAL_STYLE` : clés connues seulement (les autres sont ignorées), valeurs typées et bornées (une taille est un nombre dans un intervalle, une couleur une couleur CSS reconnue, une famille de polices un nom sans caractère de ponctuation CSS). La validation compte, parce que le rendu compose du CSS avec ces valeurs (`inlineCss`) : une « couleur » `red; background: url(https://…)` ne doit jamais atteindre une feuille de style. Un style invalide est refusé en entier, avec le chemin de la valeur fautive.
- **Pas de CSS libre, pas de script, pas d'adresse dans un style.** Un style ne nomme que des polices (par leur famille) ; leurs fichiers viennent du catalogue, de `fonts.googleapis.com`, ou du dépôt du magasin.
- **Les modèles sont du Markdown** : le HTML brut y est échappé, comme dans tout document markpage. Leurs images sont des ressources du magasin ; une image d'une autre origine est signalée à la création du document.
- **Les polices** sont analysées par le navigateur, qui les vérifie (OTS dans Chromium) ; le CLI emploie le même navigateur.

**La vie privée.** Ouvrir un document qui nomme un magasin non suivi fait une requête à GitHub, qui apprend l'adresse IP du lecteur et le magasin employé : d'où la permission demandée une fois par magasin dans l'application, et `--offline` dans le CLI.

**Le jeton de lecture.** Pour lire un magasin privé, il faut un jeton GitHub à droits limités (*fine-grained personal access token*) :

- **un seul dépôt**, le magasin, et la seule permission *Contents : lecture* : s'il fuit, il ne permet que de lire les modèles, ni d'écrire, ni de voir les autres dépôts de l'organisation ;
- **créé par un compte administrateur de l'organisation**, de préférence un compte dédié plutôt que celui d'une personne qui partira : un jeton appartient à un compte, pas à l'organisation, et meurt avec l'accès de ce compte ; selon ses réglages, l'organisation doit autoriser, voire approuver, ce type de jeton ;
- **commun aux postes** de l'organisation : c'est un secret partagé, qu'on donne de la main à la main (un gestionnaire de mots de passe, pas un courriel) ; le révoquer coupe tous les postes d'un coup, et on en distribue un nouveau ;
- **il expire** : markpage avertit un mois avant l'échéance (l'API rend la date d'expiration dans l'en-tête `github-authentication-token-expiration`), pour qu'on le renouvelle à temps ;
- il est gardé sur le poste (stockage de l'origine `markpage.org`, stockage de secrets de VS Code, variable d'environnement du CLI) et ne part que vers `api.github.com`.

Écrire dans le magasin demande un autre jeton, *Contents : lecture et écriture*, que seule la personne qui tient l'identité visuelle possède (section *Publier*).

# Limites

- **GitHub seulement**, dans cette version. Un autre hôte (GitLab, un serveur quelconque qui accepte CORS) demanderait une adresse à la place de `propriétaire/dépôt` ; la grammaire du nom qualifié le permettrait plus tard (point ouvert).
- **Les limites de l'API** : 60 requêtes par heure sans compte, d'où la lecture par `raw.githubusercontent.com` et l'index ; 5 000 avec un jeton ; la recherche, 10 par minute.
- **Le cache de `raw.githubusercontent.com`** : quelques minutes de retard pour voir une publication.
- **Un magasin privé demande un jeton sur chaque appareil**, et dans chaque intégration continue qui rend les documents.
- **La taille** : un style pèse quelques kilo-octets, une vignette quelques dizaines, une police une centaine ; GitHub déconseille les fichiers de plus de 50 Mo.

# Un cas : l'association ASSA-AZEKKA

L'association a besoin d'un papier à en-tête, de devis, de factures et de rapports d'activité, à son logo, avec son SIRET et ses mentions. Une personne (la secrétaire, ou un bénévole graphiste) tient l'identité visuelle ; une dizaine de postes produisent des documents.

**Deux dépôts privés**, dans l'organisation GitHub de l'association, aux droits distincts :

```tsv
Dépôt	Contenu	Qui écrit	Qui lit
assa-azekka/modeles	le magasin : styles, modèles, logo, polices	la personne qui tient l'identité visuelle	tous les postes, par le jeton de lecture
assa-azekka/documents	les courriers, devis, factures et rapports émis	le bureau, le trésorier	les mêmes, par la synchronisation des documents (GITHUB-SYNC-SPEC)
```

Les documents émis sont confidentiels et se conservent (dix ans pour une facture) : ils n'ont rien à faire dans le magasin, que tous les postes lisent.

**Le magasin.**

```tree
modeles/
  markpage-store.json
  index.json
  styles/
    lettre-a4/ — le papier à en-tête
    facture-a4/ — devis et factures
    rapport-a4/ — les rapports d'activité
  templates/
    lettre/lettre.md — expéditeur, logo, signature
    devis/devis.md — les prestations, la validité
    facture/facture.md — le numéro, les mentions légales
    rapport-activite/rapport-activite.md
  assets/
    logo.svg
    signature-presidence.png
```

Le SIRET, l'adresse du siège et les mentions légales (dont « TVA non applicable, art. 293 B du CGI ») sont dans le texte des modèles, à côté du logo : on les change en un endroit.

**Équiper un poste**, une fois :

1. ouvrir `markpage.org/?store=assa-azekka/modeles` ;
2. coller le jeton de lecture, reçu par le gestionnaire de mots de passe de l'association ;
3. le menu Style montre les styles de l'association, *Nouveau document ▸ Depuis un modèle…* ses modèles.

**Faire un courrier** : *Depuis un modèle ▸ Lettre*. Le document créé nomme `assa-azekka/modeles/lettre-a4@v2` ; on écrit, on exporte le PDF, on l'envoie. Le `.md` se range dans `assa-azekka/documents`.

**Changer d'adresse ou de logo** : la personne qui tient l'identité met à jour les modèles et les ressources, passe `markpage store check`, pousse, et pose l'étiquette `v3`. Les nouveaux documents ont la nouvelle adresse ; les courriers déjà écrits gardent celle de leur date, avec le style de leur date.

**Quand un bénévole part** : on retire son accès à `assa-azekka/documents` ; si le jeton de lecture a pu sortir avec lui, on le révoque et on en distribue un nouveau aux postes.

# Décisions et points ouverts

Décisions proposées, à valider :

```tsv
Question	Proposition	Raison
Où vivent les styles diffusés	dans des dépôts GitHub de disposition convenue, avec un manifeste markpage-store.json	pas de serveur ; le versionnement, l'historique et le partage sont ceux de git ; même mécanisme que fauststore
Le format d'un style	le fichier compilé existant, sans changement, validé contre le schéma de FUNDAMENTAL_STYLE	l'éditeur de style le produit déjà ; un style reste une donnée plate, sans code
Ce qui accompagne un style	des modèles (des documents markpage) et leurs ressources, dans le même magasin ; un document créé depuis un modèle est une copie indépendante	le logo et la signature sont des blocs du document, pas du style ; un courrier garde le papier à en-tête de sa date
Le style d'un modèle	toujours figé par une étiquette	un document créé depuis un modèle reste cohérent : contenu et style de la même version
Désigner un style dans un document	le nom qualifié propriétaire/dépôt/clé[@ref], dans document-style	un nom suffit à retrouver le style partout ; les noms courts restent valides
La version	sans @ref, le magasin est suivi ; avec une étiquette ou un commit, le style est figé et gardé	une correction atteint les documents courants ; un document archivé se rend à l'identique
Les styles intégrés	le premier magasin, épinglé par chaque version de markpage, jamais masqué par un autre magasin	un seul mécanisme ; note-a4 reste note-a4
Public ou privé	le magasin d'une organisation est privé ; un magasin de styles à partager est public	ne pas fournir le moyen de contrefaire ses courriers et ses factures ; on diffuse des PDF
Lire un magasin privé	par l'API, avec un jeton commun aux postes, limité au dépôt du magasin et à la lecture	un seul secret à distribuer et à révoquer ; s'il fuit, il ne permet que de lire
Lire un magasin public	sans compte par raw.githubusercontent.com ; l'index vérifié par l'empreinte git de chaque fichier	pas de limite d'API pour lire ; un magasin peut être tenu à la main
Les documents émis	dans un autre dépôt, par la synchronisation des documents	confidentiels et conservés ; droits distincts de ceux du magasin
Publier	à la main et par markpage store build, d'abord ; depuis l'éditeur de style en un commit, ensuite	utile dès la première phase, sans écrire de code de publication
```

Points ouverts :

- **La place de `@ref`.** À la fin (`acme-sa/styles/facture-a4@v3`), comme proposé, ou après le dépôt (`acme-sa/styles@v3/facture-a4`), ce qui dit mieux que la version est celle du magasin.
- **Les noms courts des magasins suivis.** Les résoudre (proposé, avec l'avertissement de `check`), ou n'accepter qu'un nom qualifié pour un style de magasin.
- **Un code commun avec fauststore.** fauststore 1.x (dans faustmodular, `src/store/`) et la synchronisation de markpage (`src/github.ts`) font les mêmes lectures et le même commit par l'API Git. Extraire une petite bibliothèque commune de transport GitHub, ou garder deux copies.
- **Le document témoin des vignettes** : un texte fixe, le même pour tous les styles d'une famille, ou un témoin fourni par le magasin.
- **Le propriétaire du magasin des styles intégrés** : `orlarey/markpage-styles`, ou une organisation (GRAME).
- **Un autre hôte que GitHub**, et la forme d'adresse qu'il demanderait.
- **Prouver l'origine d'un document.** Le dépôt privé ne fait que gêner la contrefaçon ; la preuve qu'une facture vient bien de l'association est l'objet de `SEAL-SPEC.md` : un code QR signé, vérifiable avec un téléphone, et plus tard la signature PAdES du PDF.
- **Devis et factures calculés.** Un modèle donne la mise en page et les mentions ; il ne calcule pas les totaux (quantité × prix, total, acompte) et ne tient pas la numérotation continue que la loi exige. Des tableaux calculés dans markpage, et un registre des numéros dans le dépôt des documents, sont un autre chantier, hors du magasin.

# Phases

Chaque phase est utile seule.

```tsv
Phase	Contenu	Ce qu'on peut faire ensuite
1. Lire	le manifeste, l'index et sa vérification ; le nom qualifié et la résolution asynchrone, dans l'application, l'extension et le CLI ; le cache ; suivre un magasin public ou privé, avec le jeton de lecture et l'avertissement d'expiration ; la galerie du menu Style ; la validation des styles ; le dépôt modèle markpage-store-template ; markpage store build et store check	un designer publie des styles à la main ; une organisation les suit, depuis un dépôt privé ; ses documents se rendent sur ses postes
2. Modèles et polices	les modèles et leurs ressources ; Nouveau document depuis un modèle, dans les trois clients ; les polices déclarées par le magasin ; le lien ?store=	une entreprise diffuse son papier à en-tête, ses factures et ses polices
3. Versions	les étiquettes et @ref ; le signal d'une version plus récente ; la provenance dans le PDF et dans check	les documents archivés se rendent à l'identique
4. Publier depuis l'éditeur de style	le jeton en écriture ; Publier dans un magasin… en un commit ; l'étiquette proposée	le designer ne quitte plus markpage
5. Les styles intégrés en magasin	orlarey/markpage-styles, épinglé et copié dans le site à la construction ; la suite livrée hors ligne	les styles intégrés évoluent sans nouvelle version de markpage
6. Plus tard	la découverte par le topic markpage-styles ; un autre hôte que GitHub	—
```
