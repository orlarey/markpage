---
title: Diagrammes de catégories
subtitle: Les nouveautés du bloc category dans markpage 0.1.6
author: Yann Orlarey
organization: EMERAUDE (GRAME/INRIA/INSA)
date: 9 décembre 2026
document-style: note-a4
language: fr
---

::: toc+
- **Les noms** — marques combinantes, primes et lettres en exposant.
- **Les endomorphismes** — une boucle sur l'objet, et plusieurs boucles sur un même objet.
- **Les flèches parallèles** — deux flèches de même sens, un aller-retour, trois flèches.
- **Une équation qui passe par l'identité** — le cas qui superposait deux flèches.
- **Les messages d'erreur** — le caractère fautif est nommé.
- **La taille** — proportionnelle au texte, et l'option scale.
:::

# Les noms

Un nom est une lettre suivie de lettres, de chiffres, de marques combinantes (`f̃`, `x̄`), de `_` et de primes (`f′`, `f″`, `f'`). Les lettres en exposant ou en indice comptent comme des lettres (`πˢ`, `𝕍ₙ`).

```category "Des noms décorés"
f̃  : A -> B
f′ : B -> C
g' : A -> C
x̄  : C -> D
πˢ : B -> D
g' = f′ . f̃
πˢ = x̄ . f′
```

# Les endomorphismes

Une flèche d'un objet vers lui-même est dessinée comme une boucle, tournée vers l'extérieur de la figure. Une seconde boucle sur le même objet prend un autre côté.

```category "Deux boucles sur A, une sur B"
s : A -> A
t : A -> A
f : A -> B
r : B -> B
f . s = r . f
```

# Les flèches parallèles

Plusieurs flèches entre les deux mêmes objets sont dessinées côte à côte, chacune avec son étiquette. C'est le cas d'un égaliseur :

```category "Égaliseur"
f : A -> B
g : A -> B
e : E -> A
f . e = g . e
```

Un aller-retour était auparavant dessiné sur un seul trait à deux pointes. Les deux sens sont maintenant séparés :

```category "Section et rétraction"
ι  : 𝕊 -> 𝕍₁
φ  : 𝕍₁ -> 𝕊
id : 𝕊 -> 𝕊
φ . ι = id
```

À partir de trois flèches, l'écart laisse la place aux étiquettes du milieu :

```category "Trois flèches entre A et B"
m : A -> B
g : A -> B
h : B -> A
```

# Une équation qui passe par l'identité

Une équation de la forme `g . id = g` faisait prendre `g` pour un raccourci, tracé sur `m`. Le bloc qui a révélé le défaut, recopié tel quel :

```category "mono epi iso, identité, parallèles"
m  : A -> B (mono)
e  : B -> C (epi)
i  : C -> D (iso)
g  : A -> B
id : A -> A

g . id = g
```

# Les messages d'erreur

Un caractère qu'un nom ne peut pas contenir est nommé, avec son code Unicode. Les messages sont séparés, la source du bloc n'y est plus collée, et l'erreur « empty diagram » n'est plus ajoutée en cascade. Pour `π* : A -> B`, `markpage check` répond :

```text
bloc en erreur : Erreur category — ligne 1: character "*" (U+002A) is not
allowed in a name — a name is a letter followed by letters, digits,
combining marks, "_" or primes: "π* : A -> B"
```

# La taille

Les objets sont composés à la taille du texte courant, les étiquettes un peu plus petites. L'option `scale=` de l'en-tête du bloc agrandit ou réduit une figure, entre 0,5 et 3.

```category "Carré de naturalité, taille par défaut"
Fa : FA -> FB
αA : FA -> GA
αB : FB -> GB
Ga : GA -> GB
αB . Fa = Ga . αA
```

```category "Le même, scale=1.5" scale=1.5
Fa : FA -> FB
αA : FA -> GA
αB : FB -> GB
Ga : GA -> GB
αB . Fa = Ga . αA
```
