---
title: Spécification — l'éditeur de style (couleur × format × polices × appareil)
author: Yann Orlarey
version: 0.8 (brouillon)
date: 2026-12-17
---

> **Statut :** **design exploratoire V1, non figé** — méthodo **pilotée par
> invariants** (I1–I7, §9), comme [STACK-SPEC](STACK-SPEC.md) /
> [VOLUMES-SPEC](VOLUMES-SPEC.md). **Compagnon** de
> [SETTINGS-SPEC](SETTINGS-SPEC.md) (qu'il remplace à terme côté UI),
> [STACK-SPEC](STACK-SPEC.md) (sérialisation) et [STYLE-SPEC](STYLE-SPEC.md).
> L'éditeur est publié comme préversion, la page `style.html` du site, qui compile
> aussi les styles intégrés ; une partie des champs plats qu'il produit est rendue
> par markpage (voir [STYLE-ALIGNMENT](STYLE-ALIGNMENT.md), *Séquence*). Son
> intégration à markpage.org est l'objet des v0.5 et v0.6.
>
> **v0.2** affine le principe directeur — « règles algorithmiques » devient
> **règles génératrices** — et consigne les évolutions issues de **trois nouvelles
> maquettes interactives** (couleur / polices / pages), voir *Évolutions depuis
> les maquettes*.
>
> **v0.3** introduit un **quatrième axe — l'appareil courant** (composition des
> *running materials* en en-tête / pied) et son instrument, et consigne
> l'unification des quatre facettes dans une **maquette unique et versionnée**
> (`prototypes/editeur-style.html`), voir *Axe appareil* et *Vers un seul outil*.
>
> **v0.4** consigne l'**identité de style** (nom / auteur / version / date) et les
> **deux formats de fichier** — *source* ré-éditable vs *compilé* distribuable — qui
> font de l'éditeur un outil **déployable** pour designers. L'architecture de
> compilation faisant foi est dans [STYLE-ALIGNMENT](STYLE-ALIGNMENT.md) ; voir
> *Identité & distribution*. La section *Sérialisation* (modèle front-matter
> `document-type`/`color-crans`/`extends`) est **caduque** — supplantée par ce
> modèle « source → compilateur → artefact plat ».
>
> **v0.5** (décembre 2026) renomme l'outil : l'« atelier de style » devient
> l'**éditeur de style**, publié sur le site comme la page **Style**
> (`markpage.org/style`), nom identique en français et en anglais. La section
> *Sur markpage.org* décrit son intégration : le passage avec l'éditeur de texte
> par la bibliothèque partagée, la source gardée dans la bibliothèque, l'aperçu
> rendu par markpage, la validation des styles, et quatre phases.
>
> **v0.6** (décembre 2026) consigne la **phase 1 livrée** et ce qui s'écarte du
> plan : le script de l'éditeur reste classique jusqu'à la phase 3 ; la demande
> d'application va à l'onglet qui a ouvert la page Style (`window.opener`), et non
> à tous les onglets ; voir *Sur markpage.org*, *Phase 1 : ce qui est livré*.
>
> **v0.7** (décembre 2026) consigne la **phase 2 livrée** : l'aperçu de la page
> Style est le rendu de markpage, et son critère est vérifié ; voir *Phase 2 : ce
> qui est livré*.
>
> **v0.8** (décembre 2026) consigne la **phase 3 livrée** : l'éditeur est le
> module `src/style-editor`, `build:styles` se passe de navigateur, la page parle
> français et anglais, n'emploie que les polices du catalogue et prévient sur un
> petit écran ; *Note* se rouvre à l'identique. Voir *Phase 3 : ce qui est livré*.

**Objet :** remplacer le système de réglages actuel — jugé **trop complexe**, sa
double vue *Essentiel / Avancé* ne fonctionnant pas en termes d'UX — par un
**éditeur de style** reposant sur **peu de primitives** et des **règles
génératrices**. Le résultat tient en une phrase :

> un **style** = une **carte de couleurs** × un choix de **galerie-formats** × un
> choix de **galerie-polices**.

::: toc+
- **Le problème** — pourquoi la double vision échoue, et le vrai axe de découpe.
- **Principe directeur** — deux surfaces, deux archétypes d'interaction.
- **Définition du style** — trois choix composables.
- **Axe couleur — la carte** — teinte, crans saturation × valeur, neutres, fonds.
- **Axe format — la galerie de documents** — gabarits, fixé vs ajustable.
- **Axe polices — la galerie de paires** — paires curées, taille de base.
- **Axe appareil — l'appareil courant** — running materials, zones, pile → séquence, miroir.
- **L'éditeur de style** — sélection partagée, aperçu unifié, nommage du style, identité & distribution.
- **Sur markpage.org** — la page Style, le passage avec l'éditeur de texte, l'aperçu rendu par markpage, la validation, les phases.
- **Évolutions depuis les maquettes** — le principe unifiant et ce qui a bougé depuis la v0.1.
- **Sérialisation** — branchement sur la pile de documents.
- **Invariants** — I1–I7, le contrat.
- **À trancher / hors V1** — paramètres ouverts.
:::

---

## Le problème

Le système actuel fait ~3 700 lignes sur trois fichiers et empile **trois
modèles mentaux** pour la même chose :

| Couche | Nature | Coût cognitif |
| :-- | :-- | :-- |
| **Essentiel** | déclarer une *intention* (type + apparence + quelques dials) qui se **déploie** en réglages concrets | modèle sémantique, descendant |
| **Avancé** | un rail de ~15 rubriques réglant **chaque** bouton (h1–h4 séparément, code, citation, math…) | modèle impératif, exhaustif |
| **Provenance** | par-dessus : chaque champ affiche s'il vient du type, de l'apparence, ou s'il est *surchargé* (↶) | troisième couche |

Le décompte des degrés de liberté est le vrai coupable : **18 éléments × ~9
attributs ≈ 150 boutons individuels**. Régler `h1`, `h2`, `h3`, `h4` et le titre
*séparément*, c'est cinq décisions là où une échelle typographique en donnerait
une.

::: important [Le diagnostic central]
Le basculement *Essentiel ⇄ Avancé* échoue parce que **les deux vues n'ont pas
la même forme** : l'une parle intention, l'autre parle boutons. On perd le
contexte en passant de l'une à l'autre, et on ne sait jamais laquelle fait
autorité. Le mauvais axe de découpe était **simple / avancé**. Le bon axe est
**contenu / style**.
:::

---

## Principe directeur

### Deux surfaces, séparées par l'axe contenu / style

L'édition du **contenu** et la conception du **style** deviennent deux outils
distincts.

::: columns
**L'éditeur de texte (contenu)**

On écrit du Markdown. Le seul contrôle de style est **un menu : choisir un style
par son nom**. Zéro bouton de style. Degrés de liberté côté rédaction : **1**.

---

**L'éditeur de style (style)**

Un **contenu figé** (un spécimen montrant toutes les constructions). On **clique
un élément** pour régler ses propriétés en direct. Toute la richesse vit ici,
isolée, sur du contenu figé, utilisée de temps en temps.
:::

L'infrastructure existe déjà à moitié : un style **est** un document nommé
([STACK-SPEC](STACK-SPEC.md) — `extends: <nom>`), avec les commandes *Extraire un
style* / *Nouveau à partir de…*. « Choisir un style » = choisir ce qu'on
`extends`. C'est une **re-façade**, pas une réécriture.

### Deux archétypes d'interaction, pas un moule unique

Découverte structurante : la métaphore « carte + crans » n'est **la** bonne
réponse que pour la **couleur** — le seul axe vraiment *continu et relationnel*.
**Presque tout le reste se sert mieux d'une galerie** de choix raisonnables.

| Archétype | Pour | Pourquoi |
| :-- | :-- | :-- |
| **La carte** | couleur | espace continu : familles de tons, rotation de teinte, contraste géométrique |
| **La galerie** | format, polices | choix **discrets et corrélés** qu'on reconnaît d'un coup d'œil |

::: note
Ne pas forcer l'uniformité entre axes est *précisément* ce qui rend l'éditeur de style
simple. Chaque axe réduit les degrés de liberté à sa manière : la couleur par
**regroupement**, les polices et le format par **choix dans un catalogue**, les
tailles (quand elles restent réglables) par **règle générative**.
:::

### Le principe unifiant : la règle génératrice et ses exceptions

Les maquettes (v0.2) ont fait émerger, **sous** les deux archétypes, un principe
plus profond et **commun aux trois familles** — c'est lui qu'on retient.

::: important [Règle génératrice + spécificités locales]
Chaque famille se **scinde en deux**, disposées sur **deux panneaux** :

- **à gauche, une règle *génératrice*** (globale, abstraite) qui **engendre toute
  une famille de valeurs coordonnées** à partir de très peu de paramètres, avec un
  **invariant de coordination** ;
- **à droite, l'objet concret**, rendu vivant : les **spécificités locales** (les
  exceptions posées élément par élément) **et l'aperçu**.
:::

C'est ce qui **dompte** les ~150 degrés de liberté : on ne règle pas 150 boutons,
on règle **une règle** et quelques **exceptions relatives** à cette règle.

| Famille | Règle génératrice (gauche) | Spécificités locales (droite) |
| :-- | :-- | :-- |
| **Couleur** | une **teinte** maîtresse → toute la famille se dérive ; une **famille B** en découle par un **angle d'harmonie** | le **cran** de chaque élément (sat × val, ou neutre) et sa **famille** A/B |
| **Typographie** | une **base** + un **ratio** aimanté → l'échelle modulaire ($\text{taille} = \text{base} \cdot \text{ratio}^{\text{cran}}$) | le **cran** surchargé d'un élément, son **alignement**, filet, petites capitales |
| **Pages** | le **canon de Van de Graaf** → les marges (ses **diagonales** en repère) | chaque **trait** tiré librement hors canon, le bloc de texte déplacé |

« Carte » et « galerie » de la v0.1 ne sont plus deux archétypes concurrents mais
**deux mises en œuvre** du même schéma : la carte couleur *est* une règle
génératrice (la teinte) avec ses crans (les exceptions) ; les galeries étaient une
règle génératrice **figée dans un preset**. La v0.2 **ré-ouvre** la règle à
l'édition directe (échelle typo, marges) tout en gardant le preset comme point de
départ. Cette relecture **affine l'invariant I2** (voir *Évolutions*).

---

## Définition du style

::: definition [Style]
Un **style** est le triplet composable

$$\text{style} = (\text{couleur},\; \text{format},\; \text{polices})$$

où *couleur* est une configuration de la carte, *format* un choix dans la
galerie-documents, *polices* un choix dans la galerie-paires. Les trois se
choisissent **indépendamment** et se **combinent** dans un aperçu unique.
:::

L'architecture d'ensemble :

```mermaid
flowchart TB
    subgraph editor["Éditeur — contenu"]
        MD["Markdown"] --> pick["Choisir un style<br>(par son nom)"]
    end
    subgraph atelier["Éditeur de style"]
        col["Carte couleur"]
        fmt["Galerie formats"]
        fnt["Galerie polices"]
        col --> preview["Aperçu unifié"]
        fmt --> preview
        fnt --> preview
        preview --> named["Style nommé"]
    end
    pick -. refere .-> named
    named -->|extends| stack["Pile de documents"]
```

Le côté contenu prend **un** style par son nom ; ce nom **encapsule** les trois.
L'éditeur de style est là où ce style se **compose** à partir des trois sélecteurs.

---

## Axe couleur — la carte

C'est le seul axe *carte*. Un **bac** fixe une **teinte** (hue) ; à l'intérieur,
un élément se pose sur un **cran** de la carte **saturation × valeur**.

### Crans, pas continuum

::: definition [Cran]
Une position **discrète et aimantée** dans un espace de réglage. La carte
couleur en présente une grille **6 × 6** (saturation × valeur) **plus une
colonne de neutres** ; une icône d'élément glissée **saute** de cran en cran,
elle ne prend jamais une valeur libre.
:::

La taille **6 × 6 + gris** est **figée** (I3) : assez de nuances pour une famille
riche, assez peu pour ne pas rouvrir les degrés de liberté.

L'aimantation est ce qui empêche de rouvrir les 150 degrés de liberté sous une
forme spatiale : on ne fixe pas « saturation 34 % », on pose l'élément sur *le*
cran.

### Neutres et fonds

- Une **colonne de gris** (saturation 0, blanc → noir pur) borde la palette à
  gauche, **même largeur** que les colonnes teintées. Elle donne les **neutres
  purs** que la carte à teinte fixe ne peut pas produire (encre noire franche,
  filets gris, blanc pur). Un élément déposé là **ignore la teinte** et ne bouge
  plus quand on la fait tourner.
- Deux éléments sont des **fonds** : `page` et `cover`. Ils sont cerclés sur la
  carte. Tout texte doit **contraster** avec le fond sous lequel il s'affiche —
  et comme le contraste vient de l'axe **valeur** (vertical), il est
  **géométrique** : `page` en haut (clair), l'encre en bas (sombre).

### Coordination et couture

Faire tourner la teinte d'un bac fait **pivoter toute la famille** en gardant ses
écarts de saturation et de valeur. Les rapports survivent, la cohérence est
mécanique.

::: warning [La seule couture entre axes]
`cover` est le **point de contact** entre la carte-couleur et la galerie-formats :
la **galerie** décide *s'il y a* une couverture, la **carte** décide *de sa
couleur*. C'est la seule entorse à l'orthogonalité des trois axes ; on la
**nomme** plutôt que de prétendre à l'étanchéité totale.
:::

Éléments portés par la carte (V1) :

```adt
Fond    ::= page | cover
Texte   ::= titre | h1 | h2 | h3 | h4
          | corps | notes | légende | code | en-tête
Couleur ::= Teinté(sat, val)      (* sur la palette, suit la teinte *)
          | Neutre(val)           (* colonne de gris, hors teinte *)
```

---

## Axe format — la galerie de documents

Le format de page n'est **pas** un espace de réglages fins : c'est un choix
**structurel** (couverture, recto-verso, canon, marges, folio…) dont les
décisions vont **ensemble** et dessinent un *genre de document*. Une **galerie
de vignettes** — on reconnaît la forme d'un coup d'œil — remplace les cases à
cocher. Ces gabarits **sont** les types de document markpage.

### Fixé par le gabarit vs ajustable

::: important [La ligne de partage]
La quasi-totalité du format vient **avec le gabarit** et n'est **jamais** réglée
à la main. Ne restent ajustables que les points **circonstanciels et
portables**.
:::

| Fixé par le gabarit (= le type) | Ajustable (portable / circonstanciel) |
| :-- | :-- |
| recto-verso, canon, marges & miroir, bandes en-tête / pied, folio, sauts de chapitre | **taille physique** (A4 / Letter / A5 / B5) |
| | **couverture** on/off (sauf lettre, déduite du contenu) |

Régler *canon ou pas* ou *les marges header/footer* à la main rouvrirait le piège
des 150 boutons sur l'axe le moins fait pour ça : le canon **dérive** ces valeurs
(voir [SETTINGS-SPEC](SETTINGS-SPEC.md), mode *derived*). Le gabarit les fixe.

### Les gabarits (V1)

| Gabarit | Recto-verso | Canon | En-tête | Folio | Couverture |
| :-- | :-: | :-: | :-: | :-- | :-: |
| Note technique | — | — | ✓ | centré | — |
| Rapport | — | ✓ | — | centré | ✓ |
| Article | — | ✓ | — | centré | — |
| Livre | ✓ | ✓ | ✓ | extérieur | ✓ |
| Lettre | — | — | — | — | — (verrouillé) |
| Diapos | — | — | — | — | — (16:9) |

La **couverture de la lettre** est verrouillée à *non* : son émetteur est dans le
bloc `sender` (voir [AI-AUTHORING](../AI-AUTHORING.md), *Letterhead*) — une
couverture la répéterait. Décision **déduite du contenu**, pas offerte comme
réglage.

---

## Axe polices — la galerie de paires

Choisir une police est un choix **discret et corrélé** : la paire
**titres / corps / code** va ensemble et porte un caractère. On la reconnaît en
la **lisant** — pas en composant une échelle. Donc une **galerie**, où chaque
carte est un **mini-spécimen** dans ses vraies polices.

::: important [Pas de carte taille × graisse]
Une première piste — une carte 2D où l'on pré-positionne les rôles par une règle
générative (taille = ancre × ratio^niveau) — a été **écartée** : elle demande à
l'utilisateur de *composer une échelle typographique*, un travail de designer que
la galerie lui épargne. **L'échelle (ratio) et les graisses sont bakées dans
chaque paire.**
:::

Il ne reste **qu'une poignée globale** : la **taille de base** (le corps). Titres,
notes, code en découlent par le ratio de la paire.

### Paires (V1, indicatives)

Une paire fixe **quatre rôles** : titres, corps, code (toujours monospace), et
**maths** (voir ci-dessous). La colonne *Maths* nomme le jeu de fontes MathJax
qui **s'harmonise** avec le texte.

| Paire | Titres | Corps | Maths | Caractère |
| :-- | :-- | :-- | :-- | :-- |
| Moderne | sans | sans | Fira Math | humaniste, neutre |
| Classique | serif | serif | New CM | serif de livre, sobre |
| Éditorial | grotesque | serif | STIX Two | titres tranchés, corps lisible |
| Élégant | serif ancienne | serif ancienne | New CM | raffiné |
| Technique | condensé | sans | Fira Math | dense, façon rapport |
| Contraste | grotesque | serif ancienne | STIX Two | fort écart titre / corps |

### La police mathématique

Les maths (MathJax) sont un **quatrième rôle** de la paire, **pas** un axe à part
ni un réglage exposé : elle doit **s'accorder** au texte — un corps serif appelle
des maths serif (New CM, STIX Two), un corps sans appelle des maths sans (Fira
Math). Le rôle *maths* est donc **baké dans la paire**, comme l'échelle et les
graisses. Jeux MathJax candidats : **New CM**, **Fira Math**, **STIX Two**,
**Asana**, **TeX**.

La **seule poignée** propre aux maths est `mathScale` — le corps des formules
**relatif** au corps du texte — qui **existe déjà** dans markpage (les maths
paraissent souvent trop petites ou trop grosses selon la fonte). Elle vit à côté
de la taille de base.

::: caution [Dépendances fontes — texte ET maths]
Deux limites à porter en implémentation. **(1) Texte :** les paires supposent des
fontes **disponibles** ; markpage embarque déjà Roboto Condensed / Mono, mais
des paires curées (Palatino, une didone…) posent la question **bundler vs
charger** (feuille de route *catalogue de polices*). Une paire ne doit jamais
retomber silencieusement sur un générique en production. **(2) Maths :** le
**sélecteur de jeu de fontes MathJax** était différé en attendant la stabilité de
`mathjax-full@4` (seul `mathScale` a été livré). V1 pourra donc n'harmoniser que
sur un **sous-ensemble** disponible, quitte à compléter quand v4 se stabilise.
:::

---

## Axe appareil — l'appareil courant

Le **mobilier de page répété** — titre courant, folio, chapitre, section… posé
dans les bandes en-tête / pied — est un axe **de composition** à part entière.
Trois axes le touchent, chacun répondant à une question distincte :

| Axe | Question | Ce qu'il fixe |
| :-- | :-- | :-- |
| **Pages** *(format)* | **où ?** | la **géométrie** : bandes (`headerTop` / `footerBottom`), aire courante (`runInner` / `runOuter`) |
| **Polices** | **à quoi ça ressemble ?** | le **style** du rôle `running-content` (fonte, cran, filet, PC) |
| **Appareil** | **quoi ?** | la **composition** — quels matériaux, dans quelle zone, sur quelle page |

::: definition [Appareil courant]
La table `{ bande × parité × zone → pile de matériaux }` qui décide **ce qui
apparaît** dans chaque emplacement de marge. Douze emplacements : **2 bandes**
(en-tête / pied) × **2 parités** (verso / recto) × **3 zones structurelles**
(inner / center / outer). Ce n'est pas un gadget : il se compile **1:1** sur les
*margin boxes* CSS Paged Media (`@top-left/center/right`, `@bottom-*`), chaque
matériau devenant une valeur `content` (`counter(page)`, `string(...)`, littéral).
:::

### Règle génératrice (gauche) + composition directe (droite)

Fidèle au principe unifiant :

- **à gauche**, la **règle génératrice** : des **presets d'appareil** (styles
  prédéfinis — *Vierge*, *Savant*, *Folio en pied*, *Titres en tête*, *Bords*)
  qui composent l'ensemble d'un clic, plus le champ de **texte libre** (le contenu
  du jeton `texte`) ;
- **à droite**, l'**instrument** = la double-page schématique où vivent les
  décisions locales. Les **12 zones** sont des cibles de *drop* ; à côté, une
  **réserve** de jetons glissables. On **glisse** réserve → zone (placer),
  zone → zone (déplacer), zone → dehors (retirer), avec **insertion positionnelle**
  dans la pile (le niveau de lâcher choisit le rang).

Matériaux de la réserve (V1) — le **folio arabe** et le **folio romain** sont
**deux jetons distincts** (plus de menu de numérotation) :

```adt
Matériau ::= folio | folioRomain | titreDoc | chapitre
           | section | auteur | date | texte
Zone     ::= [ Matériau ]          (* une PILE, ordonnée *)
Appareil ::= { bande × parité × zone → Zone }
```

### Paire verso / recto explicite

Verso et recto se composent **indépendamment** (listes séparées) — c'est ce qui
permet le classique *titre du livre en verso, titre de chapitre en recto*. La
**position** couture / bord, elle, est en **miroir automatique** : `inner` colle
toujours à la couture, `outer` au bord extérieur ; sur un verso, les zones
physiques gauche / droite s'échangent.

### Pile (édition) → séquence (page), inversée en verso

::: important [Le miroir de l'appareil]
Une zone est une **pile verticale** dans l'éditeur — facile à réordonner, **haut =
côté couture, bas = côté bord**. Sur la **page**, cette pile se rend **en ligne**
(séquence horizontale, séparateur `·`). Le miroir d'une double-page étant une
réflexion **gauche ↔ droite** autour de la couture, la séquence est **inversée en
verso** : `[chapitre, folio]` donne « chapitre · folio » en recto (zone droite) et
« folio · chapitre » en verso (zone gauche) — sur les deux pages, le chapitre reste
près de la couture, le folio près du bord. Empiler *verticalement* la pile en verso
**romprait** le miroir ; le rendre *en ligne inversée* le **maintient**.
:::

Les bandes sont **ancrées sur la géométrie de page** (`headerTop` / `footerBottom`,
aire `runInner` / `runOuter`), **pas** dans le bloc de texte : une bande s'affiche
dès qu'une de ses zones est non vide (aucune case en-tête / pied à cocher).

---

## L'éditeur de style

L'éditeur de style réunit les trois sélecteurs sur le **même document figé**, reliés par
deux mécanismes :

Sélection partagée
:   Cliquer un élément sur **une** carte le met en évidence sur les autres et
    affiche sa fiche complète (couleur, police, taille). C'est la **colle** qui
    fait d'un tas de sélecteurs un outil cohérent — toute carte future
    (espacement, blocs) s'y branche pareil.

Aperçu unifié
:   Un seul aperçu applique **les trois axes d'un coup** : couverture colorée si
    le format en a une, polices de la paire à la taille de base, couleurs de la
    carte, mobilier de page (bande d'en-tête, folio) selon le gabarit. Un bandeau
    en pied **nomme** le style résultant (« *Rapport · Classique · 10,5 pt ·
    teinte 213° · avec couverture* »).

Présentation retenue : **trois onglets** (Format / Polices / Couleur) et un
aperçu **persistant** à droite.

### Identité & distribution

Dès lors que des designers **produisent et diffusent** des styles, un style porte
une **identité** éditable dans l'en-tête de l'éditeur de style : **nom**, **auteur**,
**version**, **date**. Ces champs décrivent le style, pas son rendu (voir
[STYLE-ALIGNMENT](STYLE-ALIGNMENT.md) — *Identité du style et distribution*).

L'éditeur de style expose **deux formats de fichier**, reflet direct de la compilation à
sens unique :

Source — *ré-éditable*
:   `<slug>.mpstyle-src.json`. Sérialise l'**état génératif entier** de l'éditeur.
    Le designer le **garde** et le **rouvre** (*Ouvrir…*) pour continuer à éditer.
    C'est le **master**.

Compilé — *distribuable*
:   `<slug>.mpstyle.json`. Le `FUNDAMENTAL_STYLE` **plat** de markpage, tout
    résolu. C'est ce qu'on **importe dans markpage** ; il ne se **rouvre pas**
    comme éditable (compilation lossy à l'envers).

Le nom de fichier **dérive du nom** du style (slug, accents dépliés) — fini le code
opaque. L'**attribution** (`author`/`version`/`date`) voyage dans le conteneur du
compilé, relue et conservée par markpage ; la préservation **intégrale** passe par
le format source. Principe : **diffuser l'artefact, garder la source.**

---

## Sur markpage.org

Cette section (v0.5, décembre 2026) décrit comment l'éditeur de style quitte
`prototypes/` pour devenir une page du site, que chacun peut employer.

### Le constat

Avant la phase 1, l'éditeur n'existait que comme maquette, hors du site :

```tsv
Point	Constat (17 décembre 2026)
Déploiement	prototypes/editeur-style.html n'est pas publié : le build Vite n'a que trois entrées, index, demo et showcase
Fonctions	cinq facettes (Couleur, Polices, Pages, Appareil, Blocs) ; export de la source et du compilé ; réouverture de la source ; « Nouveau depuis… » sur les six archétypes
Aperçu	un dessin de la maquette (renderArtefact), pas un rendu markpage : deux rendus qui peuvent diverger
Rôle actuel	son compileStyle compile les onze styles intégrés : npm run build:styles pilote la maquette dans un Chromium sans affichage
Côté markpage	le menu Style choisit, importe, exporte et supprime un style, par fichier ; il ne crée ni ne modifie de style
Validation	parseStyleFile ne vérifie pas le contenu d'un style (style as FundamentalStyle), alors que ses valeurs entrent dans le CSS du rendu (inlineCss)
Public visé	interface en français seulement, sans i18n ; aucune règle @media, donc rien pour un petit écran
Polices	l'aperçu charge sa propre liste de Google Fonts, et ET Book depuis un CDN ; markpage a son catalogue et embarque ET Book
```

### Une page à part : Style

L'éditeur de style devient une **page distincte du site**, nommée **Style** dans
les deux langues :

- le fichier `style.html`, quatrième entrée du build Vite ; GitHub Pages le sert
  aussi sans extension, à `markpage.org/style` (à vérifier au premier
  déploiement) ;
- son nom est celui du bouton qui ouvre déjà la bibliothèque de styles dans la
  barre d'outils (`toolbar.docstyle`, « Style » en français comme en anglais) :
  le menu Style mène à la page Style.

Une page à part, et non un panneau de l'éditeur de texte, pour trois raisons :

- c'est le principe des **deux surfaces** (I7) : on écrit dans l'éditeur de
  texte, on dessine un style dans l'éditeur de style ;
- markpage ne gagne pas d'interface d'édition de style (A4 de
  [STYLE-ALIGNMENT](STYLE-ALIGNMENT.md)) ;
- les instruments (carte, double page, zones de l'appareil) demandent toute la
  largeur de l'écran.

Sur la **même origine**, les deux pages partagent le stockage du navigateur, donc
la bibliothèque de styles (`markpage:style-library`) : passer de l'une à l'autre
ne demande plus de télécharger un fichier puis de l'importer.

### Le passage entre l'éditeur de texte et Style

Le menu Style de l'éditeur de texte gagne deux entrées ; la page Style, deux
boutons :

Nouveau style…
:   Ouvre `/style?from=<clé>`, l'éditeur de style partant du style du document
    courant.

Modifier ce style…
:   Ouvre `/style?edit=<clé>`. L'entrée n'apparaît que pour un style de la
    bibliothèque qui a une source (section suivante) ; un style intégré se modifie
    par « Nouveau style… », qui en fait une copie.

Enregistrer dans ma bibliothèque
:   Compile, valide, puis range le style dans la bibliothèque, avec sa source.

Essayer sur mon document
:   Enregistre, puis demande à l'éditeur de texte de poser
    `document-style: <clé>` dans le document courant.

Deux canaux relient les onglets, tous deux propres à l'origine :

- l'événement **`storage`**, que le navigateur émet dans les autres onglets quand
  la bibliothèque change : l'éditeur de texte relit la bibliothèque, met à jour
  le menu Style et refait le rendu si le style du document a changé ;
- **`window.opener.postMessage`** pour la demande d'application, message
  `{ type: 'markpage:apply-style', key, id }`, auquel l'éditeur de texte répond
  `{ type: 'markpage:apply-style-done', id, ok }` après avoir posé la clé dans le
  front matter du document courant ; seuls les messages de la même origine sont
  lus. La demande va au seul onglet qui a ouvert la page Style : un
  `BroadcastChannel`, prévu d'abord, aurait changé le style de tous les documents
  ouverts. Sans réponse en 1,5 s, ou sans onglet d'origine, le bouton ouvre
  `/?apply-style=<clé>` dans un nouvel onglet, et l'application pose la clé après
  confirmation.

```mermaid
sequenceDiagram
    participant T as Éditeur de texte
    participant B as Bibliothèque (localStorage)
    participant S as Page Style
    T->>S: Nouveau style… (/style?from=rapport-a4)
    S->>S: réglages, aperçu
    S->>B: Enregistrer (compilé + source)
    B-->>T: événement storage : menu Style à jour
    S->>T: postMessage apply-style (window.opener)
    T->>T: document-style posé, nouveau rendu
    T-->>S: apply-style-done
```

### La source dans la bibliothèque

Le compilé ne se rouvre pas (A2). Pour que « Modifier ce style… » existe, une
entrée de la bibliothèque garde, à côté du compilé, la **source** de l'éditeur :

```adt
NamedStyle ::= { key, name, style, meta?, source? }
source     ::= { "markpage-style-src": 1, meta, state }   (* l'état génératif entier *)
```

- **Les styles intégrés** ont leur source dans `archetypes/<archétype>.mpstyle-src.json`,
  une par archétype, le format de page étant refait pour chaque taille :
  « Nouveau style… » sur `rapport-a4` ouvre l'archétype *rapport* au format A4,
  sous le nom « Rapport A4 (copie) ».
- **Un style intégré n'est jamais remplacé.** Enregistrer sous la clé d'un style
  intégré est refusé ; la page propose « <nom> (copie) ». Un style importé garde le
  droit de masquer un style intégré, comme aujourd'hui, parce que c'est un choix
  explicite.
- **Un style importé sans source** reste utilisable mais ne se modifie pas ; le
  menu Style le dit, et propose « Nouveau style… » à sa place.
- **L'export** depuis l'éditeur de texte reste celui du compilé, sans la source
  (*diffuser l'artefact, garder la source*) ; la page Style exporte les deux.
- **La taille** : un style intégré compilé fait au plus 2,7 Ko, une source
  d'archétype environ 5 Ko. Le stockage local (de l'ordre de 5 Mo par origine)
  tient plusieurs centaines de styles.

### L'aperçu : le rendu de markpage

Le panneau de droite affiche un document **rendu par markpage**, et non plus un
dessin de la maquette :

- par défaut, un **document témoin**, en français et en anglais, qui emploie tous
  les éléments du roster : couverture, titres h1 à h4, corps, notes, code,
  formules, tableau, encadré, citation, schéma, légende, plus assez de pages pour
  montrer le recto, le verso, un saut de chapitre et l'appareil courant ;
- au choix, le **document courant** de l'éditeur de texte qui a ouvert la page,
  demandé à cet onglet à chaque rendu (message `markpage:get-document`), ses
  images résolues ; sans éditeur de texte ouvert, le témoin seul.

Le rendu emploie la page `demo.html`, qui rend déjà un document dans une
`iframe` pour la vitrine, par la même fonction que l'application (`paginate`,
donc Vivliostyle) et avec les mêmes polices. Elle accepte aujourd'hui une clé de style (`?style=`) ; elle reçoit en
plus, par `postMessage`, un style compilé et un texte Markdown. Ce que la page
Style montre est donc ce que l'éditeur de texte et la CLI produiront.

Un rendu complet prend du temps : l'objectif est moins d'une seconde pour le
témoin (mesures dans *Phase 2 : ce qui est livré*). Les **instruments** gardent leur retour immédiat, puisqu'ils
sont schématiques ; l'**aperçu** se recalcule après une pause de 300 ms dans les
réglages, et le dernier rendu reste affiché pendant le calcul du suivant.

### La validation des styles

Un style est une **donnée**, jamais du code (STYLE-STORE-SPEC, *Sécurité*). Dès
que des fichiers de style circulent entre personnes, markpage doit les valider
avant de s'en servir :

```algorithm "Valider un style"
Input: o, l'objet style d'un fichier, d'une entrée de la bibliothèque ou de la page Style
Output: le style validé, ou un refus avec le chemin de la valeur fautive
for each clé k de o do
  if k n'est pas dans FUNDAMENTAL_STYLE_KEYS then ignorer k end
  if la valeur de k n'a pas le type attendu, ou sort de ses bornes then
    return refus, avec le chemin (par exemple styles.h1.color)
  end
end
return le style, réduit aux clés connues
```

```tsv
Valeur	Règle
couleur	#rgb, #rgba, #rrggbb ou #rrggbbaa, ou transparent ; rien d'autre (pas de nom de couleur, pas de fonction CSS, pas de point-virgule)
longueur, taille	un nombre, dans l'intervalle propre au champ (par exemple une taille de police entre 4 et 72 pt)
énumération	une des valeurs connues du champ (alignement, position des notes, saut de chapitre…)
famille de polices	lettres, chiffres, espaces et tirets seulement
customFonts	l'adresse commence par https://fonts.googleapis.com/ ; aucune autre adresse
texte (appareil courant, en-tête et pied)	une chaîne de longueur bornée, échappée là où elle entre dans le CSS
```

La validation s'applique à **l'import d'un fichier**, à **l'enregistrement** depuis
la page Style et à **la lecture** de la bibliothèque (une entrée ancienne et
invalide est écartée, avec un avertissement). Un style invalide est refusé en
entier. Les textes de l'appareil courant entrent dans le CSS par `cssString`
(`running-apparatus.ts`, `page-running.ts`), qui échappe la barre oblique
inverse, le guillemet et les caractères de contrôle ; les autres valeurs qui
atteignent une feuille de style (couleurs, familles, nombres) n'admettent aucun
caractère qui ferme une déclaration. La validation est `src/style-validate.ts` :
un schéma par clé de `FUNDAMENTAL_STYLE_KEYS`, vérifié au chargement du module
(une clé sans schéma est une erreur).

### Le code

Le compilateur sort de la maquette pour devenir un **module TypeScript**,
`src/style-editor/` : l'état de l'éditeur, ses valeurs par défaut, `compileStyle`,
la lecture et l'écriture de la source, les archétypes. Trois clients :

- la page Style (`style.html`, `src/style-page.ts`) ;
- `scripts/build-builtin-styles.mjs`, qui importe le module au lieu de piloter
  la maquette dans un navigateur (la variante B de
  [STYLE-ALIGNMENT](STYLE-ALIGNMENT.md), *Les styles par défaut*) ;
- les tests : en plus des allers-retours existants
  (`tests/style-roundtrip.test.ts`), compiler chaque archétype doit redonner
  `src/assets/builtin-styles.json` **octet pour octet**, ce qui prouve que
  l'extraction n'a rien changé.

**Les polices** : la page Style emploie le catalogue et le chargeur de markpage
(`src/fonts.ts`, `src/font-loader.ts`), et plus sa propre liste : une police
qu'on choisit est une police que markpage rend.

**Les langues** : les textes de la page passent par `src/i18n`, en français et en
anglais.

**Les écrans** : la page Style est un outil de bureau. Sous une largeur à fixer
(de l'ordre de 1 000 px), elle affiche un message qui le dit, plutôt que des
instruments inutilisables.

### Phases

Chaque phase est utile seule, et se termine sur un critère vérifiable.

```tsv
Phase	Contenu	Critère de fin
1. Publier	la maquette devient style.html, reliée à la bibliothèque de markpage par un module ; Enregistrer dans ma bibliothèque, Essayer sur mon document ; Nouveau style… et Modifier ce style… dans le menu Style ; l'événement storage et la demande d'application à l'onglet d'origine ; la validation des styles ; la page annoncée comme une préversion	un test de bout en bout : depuis l'éditeur de texte, Nouveau style…, changer la teinte, enregistrer ; le style apparaît dans le menu Style de l'autre onglet sans recharger, et s'applique au document ; un fichier de style invalide est refusé, avec le chemin de la valeur fautive
2. Aperçu réel	demo.html reçoit un style et un texte par postMessage ; le document témoin, en deux langues ; le document courant ; le rendu après une pause	l'aperçu du témoin et le PDF du témoin par la CLI, avec le même style, ont les mêmes sauts de page
3. Mettre en ordre	le script de l'éditeur devient le module src/style-editor ; build:styles sans navigateur ; l'anglais ; les polices du catalogue ; le message pour les petits écrans	build:styles redonne builtin-styles.json octet pour octet ; la page passe en anglais ; aucune police chargée hors du catalogue
4. Magasins	Publier dans un magasin…, la phase 4 de STYLE-STORE-SPEC	un style publié depuis la page Style se résout par son nom qualifié dans les trois clients
```

### Phase 1 : ce qui est livré

La page Style est publiée comme préversion, avec un lien vers l'éditeur de texte.

```tsv
Élément	Réalisation
La page	style.html (l'ancienne maquette), entrée du build Vite ; la galerie des archétypes est public/style-gallery.js ; npm run build:styles pilote style.html
Le pont	le script de l'éditeur reste classique et expose window.markpageStyleEditor (S, compileStyle, applySourceState, canon1_9, slug) ; le module src/style-page.ts lit ?from= et ?edit=, enregistre et applique
Le menu Style	Nouveau style… (depuis le style du document, ou le style par défaut) ; Modifier ce style… pour un style de la bibliothèque qui a une source ; l'import passe par la validation
L'éditeur de texte	écoute storage (menu et rendu à jour) et la demande d'application ; lit ?apply-style= après confirmation, puis retire le paramètre de l'adresse
La validation	src/style-validate.ts, appelée à l'import, à l'enregistrement et à la lecture de la bibliothèque ; le refus donne le chemin, par exemple style.pageBackground
Les tests	tests/style-validate.test.ts (15 tests) ; e2e/style-page.spec.ts (3 tests) : le parcours complet, la réouverture des styles intégrés, le refus d'un fichier invalide
```

**La fidélité des styles intégrés.** Rouvrir un style intégré dans la page Style et
le recompiler redonne le même style pour neuf des onze. *Note A4* et *Note Letter*
diffèrent par la couleur des liens et le filet des citations : `build:styles`
corrige ces deux valeurs après la compilation (`quoteBar`, `linkColor`), et la
source de l'éditeur ne sait pas encore les exprimer.

### Phase 2 : ce qui est livré

Le panneau de droite a deux vues : **Rendu**, par défaut, le document rendu par
markpage, et **Schéma**, le dessin instantané de la maquette, gardé pour les
réglages fins.

```tsv
Élément	Réalisation
Le cadre	demo.html?id=style-preview (src/style-preview-frame.ts) : reçoit { style, md } par postMessage, valide le style, le rend par buildDocumentDom puis paginate ; un rendu à la fois, la dernière demande remplace celles qui attendent ; les nouvelles pages se composent hors de vue, à la taille réelle, puis remplacent les anciennes
La page Style	src/style-page-preview.ts : un rendu 300 ms après le dernier changement de l'état (l'événement markpage-style-change, émis par renderArtefact) ; rien n'est envoyé si le style compilé et le texte n'ont pas changé ; l'état du rendu (Rendu…, 7 pages, ou l'erreur) dans la barre
Le témoin	src/assets/style-sample/temoin-fr.md et temoin-en.md : couverture, trois chapitres, titres h1 à h4, notes, code, formule, tableau, encadré, citation, schéma, listes ; 7 pages en Rapport A4
Mon document	l'option n'est offerte qu'avec un onglet de markpage pour origine ; son texte est redemandé à chaque rendu et quand la page Style reprend le focus
Les réglages	resolveSettingsWithStyle (style-library.ts) : un style hors de la bibliothèque, puis la langue et l'auteur du document, comme resolveDocumentSettings
Les tests	e2e/style-page.spec.ts : le témoin rendu (7 pages, ET Book chargée), un nouveau rendu après un changement, la vue Schéma, le document de l'onglet d'origine
```

**Le critère est vérifié** par `scripts/check-style-preview.mjs` : pour six styles
intégrés (Note, Lettre, Article, Rapport en A4, Livre en Letter, Présentation),
dans les deux langues et aux densités 1 et 2, l'aperçu et le PDF de la CLI ont
le même nombre de pages, et chaque page les mêmes mots, aux césures près que
`pdftotext` coupe : 24 cas sur 24.

**Un défaut trouvé en chemin.** `demo.html` ne chargeait pas ET Book (la police
embarquée de Lettre, Article, Rapport et Livre) : il composait ces styles dans
une police de repli, plus large, et Livre Letter tenait 12 pages au lieu de 10.
Le défaut touchait aussi la comparaison des styles de la vitrine ; `demo.ts`
importe désormais ET Book comme l'application et la CLI.

**Les temps**, sur le site construit (`vite preview`), Chromium sans affichage :

```tsv
Style	Pages du témoin	Premier affichage (ms)	Rendus suivants (ms)
Note A4	6	2 089	396 à 593
Rapport A4	8	2 076	472 à 517
Livre Letter	12	1 988	517 à 536
Présentation 16:9	14	1 918	489 à 558
```

Les rendus suivants sont mesurés entre l'envoi du style et l'affichage des pages,
après un changement de la taille du corps, d'où plus de pages qu'au départ ; il
faut y ajouter la pause de 300 ms.

### Phase 3 : ce qui est livré

L'ancien script de la maquette (un millier de lignes dans `style.html`) est devenu
un module TypeScript ; `style.html` ne garde que la structure de la page et ses
règles CSS.

```tsv
Élément	Réalisation
Le modèle	src/style-editor/model.ts : l'état, ses valeurs par défaut, le roster, le canon 1/9, les crans de couleur et compileStyle ; du TypeScript pur, sans DOM
Les styles intégrés	src/style-editor/builtins.ts : les six archétypes, leurs formats, et builtinSourceState, qui rouvre un style intégré depuis sa source (la page Style et les tests s'en servent)
L'interface	src/style-editor/ui.ts : les cinq facettes, leurs instruments, le dessin Schéma, les fichiers ; startEditor() rend l'API que src/style-page.ts emploie
build:styles	scripts/build-builtin-styles.mjs empaquette builtins.ts avec esbuild et l'exécute dans Node : 0,3 s au lieu d'un Chromium ; il n'écrit plus public/style-gallery.js, la galerie vient des sources des archétypes
Note	l'état sait dire un filet à gauche seulement (blocks.quote.bd.sides = left) et une couleur de liens propre (linkColor) ; les deux retouches que build:styles faisait après la compilation disparaissent ; le panneau Blocs offre les deux réglages
Les langues	src/i18n/style-strings.ts : les textes de la page en français et en anglais (le second typé sur les clés du premier) ; ?lang= donne la langue de l'onglet d'origine ; le sélecteur FR/EN de l'en-tête change les textes et le témoin sans recharger ; un nom ou un texte courant par défaut, non modifié, suit la langue
Les polices	les familles proposées sont celles du catalogue de markpage (sans et serif pour le texte, mono pour le code), chargées par loadGoogleFont ; ET Book, Roboto Condensed et Roboto Mono sont celles qu'embarque markpage ; plus de feuille Google Fonts dans style.html, plus d'ET Book depuis un CDN
MathJax	le dessin Schéma n'appelle plus MathJax depuis un CDN : ses formules sont écrites en Unicode ; l'aperçu Rendu, lui, compose les maths de markpage
Les petits écrans	sous 1 000 px de large, la page affiche un message et un lien vers l'éditeur de texte, à la place des instruments
Les tests	tests/style-editor.test.ts (7 tests) ; e2e/style-page.spec.ts (7 tests) : l'anglais, le changement de langue en place, les hôtes de polices, le petit écran
```

**Le critère est vérifié.** Les onze styles compilés par le module sont ceux de
`builtin-styles.json`, octet pour octet ; seul a changé le champ `version` de
leurs métadonnées, qui suit la version du paquet (0.55.12). Le test le vérifie à
chaque passage, et vérifie aussi que les onze se rouvrent depuis leur source à
l'identique, *Note A4* et *Note Letter* comprises. En anglais, la page n'a plus
de texte français ; les seules requêtes hors du site vont à `fonts.googleapis.com`
et `fonts.gstatic.com`, pour les polices du catalogue.

**La fidélité du portage** : chaque facette et chaque vue du Schéma, comparées
pixel à pixel à l'ancienne page, ne diffèrent que là où c'était voulu (le filet
de la citation dans le Schéma, les réglages nouveaux de Blocs, les formules
sans MathJax) et par les italiques (voir ci-dessous).

**Un défaut trouvé en chemin.** Le nombre de caractères par ligne, sous
l'instrument Pages, était faux : le nom de police passé au canevas n'était pas
entre guillemets (`11px Source Serif 4`), déclaration invalide que le navigateur
ignore ; la mesure se faisait dans la police par défaut de 10 px. Le Rapport A4
annonçait 108 caractères par ligne ; c'est 66.

**Les italiques des polices du catalogue**, corrigées après la phase 3.
`loadGoogleFont` ne demandait que les graisses droites (`:wght@400;600;700`) :
le navigateur penchait le romain, dans la page Style comme dans les documents
rendus par markpage (le PDF de *Note A4* n'embarquait que `SourceSerif4-Regular`).
Le chargeur demande désormais l'axe `ital,wght` (`0,400;…;1,400;…`) pour chaque
famille du catalogue qui a des italiques, c'est-à-dire toutes sauf Fira Code
(marquée `italic: false` : Google répond, mais sans face italique) ; l'aperçu
paginé attend aussi la face `italic 400` avant de composer. Le PDF de *Note A4*
embarque maintenant `SourceSerif4-Italic` et `IBMPlexMono-Italic`.

### Points ouverts

- **Le dessin schématique de la maquette** : gardé comme vue *Schéma* (phase 2).
  Le supprimer quand les instruments suffiront à régler ce qu'il montre.
- **Le premier affichage** (environ 2 s) charge `demo.html` et ses modules dans
  le cadre ; il pourrait commencer pendant le chargement de la page Style.
- **L'extension VS Code** : une commande qui ouvre `markpage.org/style` ? Elle ne
  partagerait pas la bibliothèque, qui est celle du navigateur ; les magasins
  (phase 4) règlent ce partage.
- **La version de la source** : le marqueur `"markpage-style-src": 1` devra
  changer à la première modification incompatible de l'état ; la page Style devra
  alors savoir lire les anciennes sources.

---

## Évolutions depuis les maquettes

Trois maquettes interactives autonomes ont été construites — **couleur**,
**polices**, **pages** (`prototypes/editeur-{couleurs,polices,pages}.html`,
servies en local). Elles ont validé le principe unifiant (§*Principe directeur*)
et fait bouger plusieurs décisions de la v0.1.

::: note [Terminologie]
« Règles **algorithmiques** » devient « règles **génératrices** » : le mot dit
mieux qu'une règle-maîtresse *engendre* une famille entière avec un invariant de
coordination, et que les réglages fins en sont des *exceptions relatives*.
:::

Ce qui a bougé (⟳ = revient sur une décision v0.1) :

⟳ Échelle typographique ré-ouverte
:   §*Polices* avait **écarté** la « carte taille × graisse » au profit d'une
    galerie de paires. La maquette la **ré-introduit, interactive** : on part
    d'une paire (familles + ratio + maths), puis on **surcharge** chaque rôle et
    on **règle l'échelle** — ratio **aimanté** sur les ratios nommés (tierce,
    quarte, quinte, nombre d'or…), **crans réglables** par élément. La paire reste
    le **point de départ**, plus l'unique choix.

⟳ Marges directement éditables
:   §*Format* posait « marges **jamais** réglées à la main ». L'éditeur de pages
    les rend **glissables** : double-page permanente, **diagonales du canon en
    repère** (le canon *guide*, ne *verrouille* pas), poignées **hors page** pour
    ne pas masquer les intersections, bloc de texte déplaçable. Les gabarits
    restent des **presets** de départ.

⟳ Deuxième famille de teinte
:   §*Tranché* disait « un seul bac ». La maquette ajoute une **famille B
    relative** : $H_2 = H_1 + \text{angle}$ (analogue +30°, triadique +120°,
    split-complémentaire +150°, complémentaire +180°, + réglage fin). $H_1$ reste
    **maître** — le tourner pivote les deux familles, l'angle re-choisit leur
    rapport. Chaque élément choisit sa famille (A/B) ; les **neutres** restent
    partagés, hors teinte.

Roster unifié (noms anglais)
:   Les trois familles partagent **la même liste d'éléments**. Tous ne portent pas
    tous les axes (table ci-dessous).

`math` reçoit une couleur
:   Comme `code`, `math` devient un élément **à double axe** : une **couleur** *et*
    une **échelle × corps** (jugée en ligne dans un paragraphe de corps). Les
    surfaces `page` / `cover` restent **couleur seule**.

Alignement ≠ justification
:   L'ancienne puce « justification » (G/C/D/**J**) des titres devient
    **alignement** (G/C/D) — « justifié » n'a pas de sens sur un titre. La
    **justification** (remplir les deux bords) est une propriété des
    **paragraphes / corps**, distincte.

`running-content` : alignement structurel
:   L'en-tête / pied n'a **pas** d'alignement libre — ses **trois zones** (inner /
    center / outer) sont *spine-aware* : inner = gauche, center = centre, outer =
    droite (miroir en verso). Il garde couleur, taille (cran d'apparat), filet et
    petites capitales.

Appareil courant — nouvelle facette (4ᵉ axe)
:   La **composition** des *running materials* devient un axe propre
    (§*Axe appareil*), à côté de couleur / polices / pages. Il **complète** le rôle
    `running-content` : Polices en règle le *style*, **Appareil** en règle le
    *contenu* (quels matériaux, quelle zone, quelle page). Zones = **piles** ;
    pile (éditeur) → **séquence en ligne inversée en verso** (miroir) ; folio arabe
    et romain en **deux jetons**.

`cover` = style seul dans l'éditeur
:   La **présence** d'une couverture et son **contenu** relèvent de la **mise en
    page**, pas de l'éditeur de style : les cases « document avec couverture » /
    « bloc métadonnées » en ont été **retirées**. Ne restent, côté style, que le
    **zoom** et l'**alignement** du bloc de couverture. *(Discipline de tri :
    règle ? spécificité ? — sinon, hors de l'outil.)*

### Le roster unifié et ses axes

Chaque élément ne porte pas forcément les trois axes — `couleur` (cran + famille),
`taille` (cran modulaire **ou** échelle × corps), `détails` (alignement · filet ·
petites capitales) :

| élément | couleur | taille | détails |
| :-- | :-: | :-: | :-- |
| `page` *(surface)* | ✓ | — | — |
| `cover` *(surface)* | ✓ | — | — |
| `running-content` | ✓ | cran | filet · PC · **alignement structurel** |
| `title` · `subtitle` | ✓ | cran | alignement · filet · PC |
| `h1` · `h2` · `h3` · `h4` | ✓ | cran | alignement · filet · PC |
| `body` | ✓ | cran *(ancre)* | **justification** (du paragraphe) |
| `code` | ✓ | échelle × corps | — |
| `math` | ✓ | échelle × corps | — |
| `caption` · `note` | ✓ | cran | — |
| `metadata` | ✓ | cran | alignement · filet · PC |

### Vers un seul outil

But : réunir les familles en **un seul outil**, sur une **coquille commune** — un
sélecteur de facette (**Couleur / Polices / Pages / Appareil**, les quatre au-dessus
des deux panneaux d'édition) ; à gauche les **règles génératrices** de la facette
active, à droite un **panneau hybride** : un **artefact** live (une vraie page **à
l'échelle** — vues Couverture / Recto / Chapitre / Recto-verso — reflétant toutes
les facettes, toujours visible) **+** l'**instrument** de la facette (carte,
échelle, double-page à poignées, ou double-page à zones-piles pour l'appareil). Un
seul **modèle de style** partagé ; changer de facette ne perd rien. La séparation
artefact ↔ instrument est **glissable**.

::: note [Clusters d'éléments sur une même case (carte couleur)]
Quand plusieurs éléments partagent un même cran, leurs pastilles se **regroupent en
pile compacte** (superposition en éventail) dans la case, et se **déploient au
survol** sur un fond translucide élevé — lisibles et attrapables individuellement
sans rouvrir la grille.
:::

::: important [Invariant I2 affiné]
« Deux archétypes seulement » (carte / galerie) est **remplacé** par un principe
unique — **règle génératrice + spécificités locales** — dont carte, échelle et
double-page sont trois instances. Les autres invariants (aimantation des crans,
sérialisation du cran, un seul degré de liberté côté rédaction, fonds qui
contrastent) **tiennent**.
:::

---

## Sérialisation

::: warning [Section caduque — conservée comme trace de conception]
Ce modèle (sérialiser le style en **clés de front-matter** `document-type` /
`color-crans` / `extends`, aplati par le moteur de pile) a été **abandonné**. La
sérialisation effective est désormais **deux fichiers** — *source* génératif et
*compilé* plat — décrits en *§ Identité & distribution* et, pour l'architecture,
dans [STYLE-ALIGNMENT](STYLE-ALIGNMENT.md). markpage **ne dérive plus** de style
depuis le front-matter (7 clés minimales ; seule `language` override). On garde le texte
ci-dessous pour mémoire du raisonnement « stocker le cran, pas la couleur », qui
reste vrai — mais côté **source de l'éditeur**, pas côté front-matter markpage.
:::

Un style se **sérialise** sur le modèle de la pile
([STACK-SPEC](STACK-SPEC.md)) : un document-style porte, en clés de front-matter
ou dérivées,

```yaml
document-type: report        # choix galerie-formats
page-size: A4                # ajustable circonstanciel
cover: true                  # ajustable circonstanciel
font-pair: classique         # choix galerie-polices (fixe titres/corps/code/maths)
font-base: 10.5              # la poignée globale
math-scale: 1.0              # corps des maths, relatif au texte
color-hue: 213               # LE bac — une seule teinte (I : un seul bac)
color-crans: "page:n0 cover:4,4 titre:4,4 h1:4,3 h2:3,2 corps:n4 notes:n3 code:n4 en-tete:n2"
```

Un document contenu fait `extends: <ce-style>` ; l'aplatissement
([STACK-SPEC](STACK-SPEC.md), moteur `extends` + `insert`) produit le `.md`
autonome rendu *in fine*.

### La table des crans (le cœur de l'intégration)

::: important [Stocker le cran, pas la couleur]
Chaque élément a une **position** sur la carte, pas un hexadécimal. On sérialise
**le cran**, pas la couleur résolue — sinon la coordination « une seule teinte,
toute la famille pivote » (§4) ne survivrait pas à la sauvegarde. `color-crans`
encode la table `{élément → cran}` : `4,3` = saturation-cran 4, valeur-cran 3
(teinté) ; `n4` = neutre cran 4 (hors teinte). La couleur finale est **dérivée**
de `color-hue` + le cran au rendu.
:::

Contrainte réelle : le front-matter markpage est un **sous-ensemble plat de
YAML** — paires scalaires, **pas** de listes ni de dictionnaires imbriqués
([FRONTMATTER-SPEC](FRONTMATTER-SPEC.md)). La table ne peut donc pas être un dict
YAML. **Forme retenue : une chaîne scalaire compacte**, une seule clé
`color-crans` listant toutes les positions :

```yaml
color-hue: 213
color-crans: "page:n0 cover:4,4 titre:4,4 h1:4,3 h2:3,2 corps:n4 notes:n3 code:n4 en-tete:n2"
```

Une clé, dense, portable ; un petit **parseur maison** la relit (jetons
`élément:cran`, `cran` = `s,v` teinté ou `n<i>` neutre). Écarté : une clé plate
par élément (`color-h1: 4,3`…), plus lisible mais verbeuse et bruyante dans le
front-matter.

C'est **ça, « figer le vocabulaire de pile »** : la forme est arrêtée, reste à
écrire le code qui la lit et la dérive en couleurs. Les clés existantes
(`page-size`, `margins`, `font-*`) restent le vocabulaire ; ce qui s'ajoute
(`color-hue`, `color-crans`, `font-pair`, `font-base`, `math-scale`) est le vrai
**premier chantier** d'intégration.

::: warning [Le piège de dérivation, déjà rencontré]
Les réglages sont dérivés au rendu d'un **patch de pile**, pas du type de
document en direct. Le `document-type` est développé en clés concrètes **à
l'écriture**. Ajouter un drapeau au modèle d'un type **ne l'atteint pas** au
rendu — il faut l'inscrire au vocabulaire de la pile. Vérifié à la sonde lors du
correctif « lettre sans couverture ».
:::

---

## Invariants

Le contrat que toute implémentation doit préserver.

I1 — **Style = (couleur, format, polices)**
:   Trois choix composables et indépendants ; leur combinaison, plus rien
    d'autre, définit le style.

I2 — **Deux archétypes seulement** *(affiné en v0.2)*
:   La *carte* pour la couleur ; la *galerie* pour le format et les polices. Pas
    de troisième métaphore, pas d'uniformisation forcée. **v0.2** relit ces
    archétypes comme deux instances d'un principe unique — *règle génératrice +
    spécificités locales* (§*Principe directeur*).

I3 — **Aimantation, jamais de valeur libre par élément**
:   Sur la carte, une icône saute de cran en cran. Aucune saisie de valeur
    continue par élément dans le flux courant.

I4 — **Le gabarit fixe le genre ; seul le circonstanciel est ajustable**
:   Recto-verso, canon, marges, bandes, folio viennent avec le gabarit. Taille
    physique et couverture sont les seules exceptions ajustables.

I5 — **`page` et `cover` sont les fonds ; tout texte contraste**
:   Le contraste est géométrique (axe valeur). Un titre de couverture
    auto-contraste avec sa couverture.

I6 — **Un style est sérialisable et se branche sur la pile**
:   Il s'exprime en front-matter / clés de pile et se rend via `extends` +
    aplatissement. Aucun style ne vit uniquement dans l'appli.

I7 — **Côté rédaction, un seul degré de liberté**
:   Choisir un style par son nom. Toute la richesse est dans l'éditeur de style, jamais
    dans l'éditeur de contenu.

---

## Tranché

- **Nombre de crans** de la carte couleur : **6 × 6 + colonne de gris**, figé
  (§4, I3).
- **Couleur — deux familles de teinte** *(révisé en v0.2)* : une teinte
  **maîtresse** + une **famille B relative** (angle d'harmonie), plus les neutres
  partagés hors teinte. Révise le « un seul bac » de la v0.1 — voir *Évolutions*.
- **Police mathématique** : quatrième rôle **baké dans la paire**, harmonisé au
  texte ; seule poignée propre = `math-scale` (§6).
- **Sérialisation de la couleur** : **une chaîne scalaire compacte** unique
  (`color-crans: "…"`), pas une clé par élément (§8).

## À trancher / hors V1

- **Jeu de fontes MathJax** : quels jeux réellement disponibles en V1 (dépend de
  la stabilité `mathjax-full@4`) et lesquels associer à chaque paire.
- **Catalogue de polices** : quoi bundler vs charger (feuille de route
  *catalogue de polices*).
- **Sérialisation de l'appareil** : la composition `{ bande × parité × zone → pile }`
  (§*Axe appareil*) devra suivre la même discipline **chaîne scalaire compacte** que
  `color-crans` dans le front-matter plat — forme exacte à arrêter.
- **Échappatoire fine** : la fiche d'élément de l'éditeur de style est le lieu naturel
  pour saisir une valeur exacte sur un cas récalcitrant, **sans** polluer les
  cartes — à spécifier si le besoin se confirme.
- **Autres axes possibles** en galeries (espacement / densité, habillage des
  blocs) — à dérouler après V1 s'ils se justifient.

---

## Maquettes de référence

**v0.3 — maquette unifiée** (`prototypes/editeur-style.html`, versionnée, servie
via `python3 -m http.server`) : la coquille commune à **quatre facettes**
(Couleur / Polices / Pages / **Appareil**), artefact à l'échelle + instrument par
facette. C'est la référence vivante ; les trois maquettes v0.2 ci-dessous restent
comme sources de chaque famille.

**v0.2 — maquettes interactives locales** (`prototypes/`, servies via
`python3 -m http.server`), une par famille, déjà coulées dans la coquille
gauche-règles / droite-objet :

- **Éditeur de couleurs** — `prototypes/editeur-couleurs.html` : teinte maîtresse
  et famille B (angle d'harmonie), carte à deux familles avec neutres, aperçu.
- **Éditeur de polices** — `prototypes/editeur-polices.html` : échelle modulaire
  interactive (base + ratio aimanté, crans réglables), alignement / filet /
  petites capitales par élément, `code` & `math` × corps jugés en ligne.
- **Éditeur de pages** — `prototypes/editeur-pages.html` : double-page, diagonales
  du canon en repère, marges libres à **poignées externes**, bloc de texte
  déplaçable, poignées d'angle, ligne de titre.

**v0.1 — maquettes d'origine** (Claude artifacts) :

- **Carte couleur** —
  <https://claude.ai/code/artifact/f5cfa593-c49a-4218-89d9-92a5404433ca>
- **Galerie de formats** —
  <https://claude.ai/code/artifact/130ee92b-59ae-41b2-bae9-d060d4f64583>
- **Galerie de polices** —
  <https://claude.ai/code/artifact/ba08606f-7622-4e1e-ad95-b6cbbf884d80>
- **Atelier complet** (les trois axes + aperçu unifié) —
  <https://claude.ai/code/artifact/fdf65c95-d2fd-42c7-a30f-554e9e3c80b3>
