---
title: La page et son style
subtitle: Un document témoin pour l'éditeur de style
author: Prénom Nom
organization: Mon organisation
date: 17 décembre 2026
language: fr
---

# La page

Ce document sert de **témoin** : il emploie chacun des éléments qu'un style règle, pour qu'on juge d'un coup d'œil la couleur, les polices, la mise en page et l'appareil courant. Son texte parle de ce qu'il montre. On y trouve de l'*italique*, du **gras**, du code en ligne comme `compileStyle()`, un [lien vers markpage.org](https://markpage.org) et une note de bas de page[^gris].

Une page bien composée se lit sans qu'on y pense. Le corps de texte en porte la lecture continue ; sa taille est l'ancre de toute l'échelle typographique, et les titres s'en déduisent par un rapport constant. L'interligne, le gris du texte et la justification décident du confort de lecture bien plus que la police elle-même.

[^gris]: Le *gris typographique* est l'impression de densité que donne un bloc de texte vu de loin, quand on ne lit plus les mots.

## Les proportions

Les marges ne sont pas un vide : elles encadrent le bloc de texte et lui donnent sa place sur la feuille. Le canon des proportions divise la page en neuf bandes, en hauteur comme en largeur ; le bloc de texte en occupe six, la marge intérieure une, la marge extérieure deux.

### Le recto et le verso

En recto-verso, les pages vont par paires. La marge intérieure d'une page touche celle de la page voisine, et les deux blocs de texte se regardent par-dessus le pli. La couverture est seule, à droite ; chaque chapitre commence sur un recto, quitte à laisser une page blanche.

#### Le blanc de pied

Le pied de page reçoit le folio et, selon le style, le titre courant. Il laisse assez de blanc pour que la page respire.

| Format | Largeur (mm) | Hauteur (mm) | Rapport |
|--------|-------------:|-------------:|--------:|
| A4     | 210          | 297          | 1,414   |
| Letter | 216          | 279          | 1,294   |
| 16:9   | 254          | 143          | 0,563   |

> La typographie est l'art de disposer les signes de façon à servir le texte, et non de l'orner.

## Les couleurs

Une carte de couleurs part de deux familles, chacune dérivée d'une teinte. Les titres prennent leurs crans dans la première, les éléments secondaires dans la seconde ; le texte reste sur l'axe des gris.

::: note [À retenir]
Une couleur se choisit par son rôle : un titre, une légende, un filet. Changer la teinte de départ change toute la carte d'un coup, sans défaire les rapports entre les éléments.
:::

# Les formes

Un document technique ne contient pas que de la prose. Le style règle aussi l'allure des formules, du code, des tableaux et des schémas, et la taille de leurs légendes.

## Les formules

La moyenne d'une suite de valeurs $x_1, \dots, x_n$ et son écart type s'écrivent :

$$
\mu = \frac{1}{n}\sum_{i=1}^{n} x_i,
\qquad
\sigma = \sqrt{\frac{1}{n}\sum_{i=1}^{n} (x_i - \mu)^2}.
$$

La taille des formules suit celle du corps de texte, multipliée par l'échelle mathématique du style.

## Le code

```typescript "Dériver l'échelle des tailles"
function deriveFontSizes(base: number, ratio: number): number[] {
  // Chaque niveau de titre multiplie le précédent par le même rapport.
  return [0, 1, 2, 3, 4, 5].map((step) => base * ratio ** step);
}
```

Le code en bloc emploie la police à chasse fixe du style, à une taille un peu réduite par rapport au corps.

## Les schémas

```mermaid "Du style au document"
flowchart LR
  A[Éditeur de style] --> B[Style compilé]
  B --> C[Bibliothèque]
  C --> D[Document rendu]
```

Le schéma ci-dessus porte une légende numérotée, que le style compose comme celle des tableaux et des listings.

### Les listes

Une liste ordonnée :

1. choisir une teinte ;
2. choisir un format de page ;
3. choisir une paire de polices.

Une liste de définitions :

Folio
: Le numéro de la page, en tête ou en pied.

Titre courant
: Le titre du document ou du chapitre, répété sur chaque page.

# L'appareil

L'**appareil courant** est ce qui se répète d'une page à l'autre : le folio, le titre du document, le titre du chapitre, l'auteur ou la date. Le style dit où chacun se place, en tête ou en pied, à gauche, au centre ou à droite, et différemment sur le recto et le verso.

## Ce qui se répète

Sur le verso, on met souvent le titre du document ; sur le recto, celui du chapitre. Le folio se place du côté extérieur, là où le pouce tourne la page. Une page qui ouvre un chapitre ne porte en général pas de titre courant.

Ce paragraphe et les suivants allongent le document pour qu'il occupe plusieurs pages : c'est sur une suite de pages qu'on juge l'appareil courant, les sauts de chapitre et la place des notes[^place].

[^place]: Selon le style, les notes vont en pied de page, en marge ou en fin de document.

## Ce qui se règle

Le style fixe aussi la manière dont s'ouvre un chapitre : sur une nouvelle page, sur un recto, ou à la suite du texte. Il fixe la numérotation des sections, sa profondeur et la forme du numéro de chapitre.

Un bon style est discret. On le remarque quand il manque : un titre trop proche du texte qui le précède, une note trop grande, un folio qui change de place d'une page à l'autre. Le document témoin sert à voir ces défauts avant qu'ils n'atteignent un vrai document.
