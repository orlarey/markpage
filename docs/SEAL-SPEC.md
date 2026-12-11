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
- **Objet** — rendre vérifiable par n'importe qui, avec un téléphone, qu'une facture, un devis ou un reçu vient bien de son émetteur.
- **Le principe** — l'émetteur signe les champs essentiels et l'empreinte du texte du PDF ; le code QR porte le tout ; la clé publique est sur son domaine.
- **Ce qui est signé** — les champs affichés, l'empreinte du texte du PDF, l'extraction et la normalisation qui la définissent, et ce que chacun protège.
- **Le format** — le contenu du code QR, la clé publiée, la révocation.
- **Sceller** — dans le document, dans le CLI, dans l'application, dans une action GitHub.
- **Vérifier** — au scan, et en déposant le PDF sur markpage.org.
- **Ce que le sceau garantit, et ce qu'il ne garantit pas** — les risques restants.
- **Le sceau et la signature PAdES** — deux outils pour deux besoins.
- **Décisions et points ouverts**
- **Phases**
:::

# Objet

Une petite organisation (l'association ASSA-AZEKKA de `STYLE-STORE-SPEC.md`) émet des courriers, des devis, des factures, des reçus fiscaux et des attestations. À l'heure de la contrefaçon facile, son destinataire doit pouvoir s'assurer qu'un document vient bien d'elle et n'a pas été modifié ; la fraude type est la vraie facture recopiée avec un autre IBAN.

La signature PAdES d'un PDF répond à la question, mais elle demande un certificat payant d'une autorité reconnue, ne se vérifie guère qu'avec Acrobat Reader, et disparaît à l'impression. Cette spécification définit un mécanisme plus léger, inspiré du 2D-Doc français (le code-barres signé des avis d'imposition) : le **sceau**, un code QR signé, qu'on vérifie avec n'importe quel téléphone, y compris sur papier, et qui ne demande aucun certificat.

Sceau
:   Un code QR imprimé dans le document, qui porte des champs du document, l'empreinte de son texte, et la signature de l'émetteur sur l'ensemble.

Émetteur
:   Celui qui scelle, identifié par un **nom de domaine** qu'il contrôle (`assa-azekka.fr`) : c'est là qu'il publie sa clé publique.

Champs
:   Les données du document que le vérificateur affiche (le numéro, la date, le destinataire, le montant, l'IBAN), pour que le destinataire les compare à ce qu'il a sous les yeux.

Empreinte du texte
:   Le SHA-256 du texte du PDF, extrait par un procédé standard et normalisé : quiconque a le PDF peut la recalculer, avec markpage ou avec des outils courants.

# Le principe

```mermaid
sequenceDiagram
  participant E as Émetteur (trésorier)
  participant D as Domaine de l'émetteur
  participant R as Destinataire
  participant V as markpage.org/v
  E->>D: publie la clé publique (une fois)
  E->>E: rend le PDF, hache son texte, signe, tamponne le code QR
  E->>R: envoie le PDF (ou le papier)
  R->>V: scanne le code QR (les données restent dans le fragment #)
  V->>D: lit la clé publique
  V->>R: « Facture 2026-042, 340,00 €, IBAN …, émise par assa-azekka.fr ✓ »
  R->>V: dépose le PDF (facultatif)
  V->>R: « le texte de ce PDF est celui qui a été scellé ✓ »
```

1. **Une fois** : l'émetteur crée une paire de clés Ed25519. Il garde la clé privée et publie la clé publique sur son domaine, à une adresse convenue.
2. **À chaque document** : markpage rend le PDF en réservant la place du code QR, extrait son texte et en calcule l'empreinte, lit les champs dans le front matter, signe l'ensemble, puis dessine le code QR à la place réservée.
3. **À la vérification** : le téléphone ouvre l'adresse du code QR sur markpage.org ; la page lit la clé publique sur le domaine de l'émetteur, vérifie la signature dans le navigateur, et affiche les champs avec le domaine de l'émetteur. Le destinataire compare. S'il a le PDF, il le dépose sur la même page, qui recalcule l'empreinte de son texte : tout le texte du document est alors vérifié, pas seulement les champs.

La confiance repose sur le **domaine** : est authentique ce qui est signé par la clé que publie `assa-azekka.fr`. Pas d'autorité de certification, pas de coût ; en contrepartie, le destinataire doit savoir quel est le vrai domaine de l'émetteur (section *Ce que le sceau garantit*).

# Ce qui est signé

**Les champs**, que le document déclare dans son front matter, sous la clé `seal`, dans l'ordre où le vérificateur les affiche. Les étiquettes sont libres, dans la langue du document ; c'est le modèle qui les fixe (un modèle de facture, de reçu fiscal, d'attestation) :

```yaml
seal:
  Facture: 2026-042
  Date: 11 décembre 2026
  Client: M. Jean Dupont
  Montant: 340,00 €
  IBAN: FR76 3000 4000 0312 3456 7890 143
```

**L'empreinte du texte**, calculée sur le PDF lui-même :

```math
H(P) = \mathrm{SHA256}\left(\mathrm{tag} \parallel N(T(P))\right)
```

- $T(P)$ est le texte du PDF $P$, **extrait dans l'ordre où il est écrit** dans le PDF, page après page : c'est ce que donnent `pdftotext -raw` (Poppler) et pdf.js (Mozilla). L'ordre « de lecture » qu'un extracteur reconstitue par la géométrie (`pdftotext` sans option) ne convient pas : il varie d'un outil à l'autre ;
- $N$ est la normalisation ci-dessous, qui efface ce sur quoi les extracteurs divergent sans effacer ce qui a un sens ;
- $\mathrm{tag}$ est la ligne `markpage-seal-text/1` suivie d'un LF : elle fixe la version du calcul.

```algorithm "Normaliser le texte extrait, N(T)"
Input: le texte extrait T
Output: le texte normalisé
T ← NFKC(T) : les ligatures (ﬁ, ﬂ) et les formes de compatibilité se décomposent
T ← casefold(T) : un titre en majuscules par le style donne MAJUSCULES chez l'un, Minuscules chez l'autre
supprimer de T chaque U+2010 ou U+00AD, et les blancs qui le suivent : les coupures de fin de ligne
remplacer dans T toute suite de blancs (espaces, tabulations, fins de ligne) par une espace ; ôter celles des bords
supprimer l'espace avant . , ; : ! ? ) ] » et après ( [ «
return UTF8(T)
```

Trois choix de cette normalisation méritent leur raison :

- **Les coupures.** Chromium dessine la coupure automatique d'un mot en fin de ligne avec le trait d'union U+2010 (« méthodolo‐gique »), alors que les traits d'union de l'auteur restent des U+002D (« demi-journée », « 2026-042 ») : on retire les unes sans toucher aux autres.
- **Les espaces sont gardées**, ramenées à une seule. Les supprimer toutes rendrait les extracteurs plus concordants, mais confondrait deux textes différents : dans un tableau, « 2 120,00 € » (2 fois 120 €) et « 21 20,00 € » donneraient le même texte.
- **La casse est perdue** : un faussaire peut changer une majuscule sans changer l'empreinte, ce qui ne change le sens d'aucune facture.

**Pas de circularité.** Le code QR fait partie du PDF ; il n'entre pourtant pas dans le texte haché, parce qu'il n'est pas du texte. markpage rend d'abord le PDF avec la place du sceau réservée, légende comprise ; il extrait le texte et en calcule l'empreinte ; il signe ; puis il **tamponne** le code QR dans la place réservée, en tracés vectoriels, sans aucun caractère. Le texte du PDF final est exactement celui qui a été haché ; la mise en page n'a pas bougé.

**L'expérience.** Une facture d'essai (en-tête, tableau, paragraphe justifié avec des coupures, IBAN, note de bas de page), rendue par markpage, puis extraite par trois outils indépendants :

```tsv
Extraction	Ordre	Empreinte normalisée
pdftotext -raw (Poppler)	ordre d'écriture	a611bffa…
pdf.js 5.7 (2026)	ordre d'écriture	a611bffa…
pdf.js 3.11 (2023)	ordre d'écriture	a611bffa…
pdftotext sans option	ordre de lecture reconstitué	différente : le bloc du destinataire est déplacé
le même document rendu une seconde fois	ordre d'écriture	a611bffa…, alors que les deux PDF diffèrent en octets
```

Avant normalisation, les trois extractions différaient par la casse du titre (« FACTURE » chez pdf.js, « Facture » chez Poppler), par une espace entre l'appel de note et le point, et par la représentation des coupures. Après normalisation, elles coïncident. Une suite de tests sur le corpus de markpage le vérifiera pour chaque nouvelle version des extracteurs.

**Ce que l'empreinte ne couvre pas : les images.** Le logo, la signature manuscrite, un tampon scanné. Leur empreinte ne se retrouve pas à partir du PDF : Chromium réencode les images PNG en les incorporant, de sorte que les octets du PDF ne sont pas ceux du fichier d'origine. D'où une règle : **ce qui compte s'écrit en texte**, jamais en image (un IBAN, un montant, une référence).

**Ce que chacun protège :**

```tsv
Élément	Qui peut le contrôler	Contre quoi
les champs	le destinataire, au scan, en les comparant au document, y compris sur papier	un document inventé ; un sceau recopié d'un vrai document sur un faux (le numéro, le montant ou l'IBAN ne correspondent plus) ; un texte affiché qui n'est pas le texte du PDF (section Ce que le sceau garantit)
l'empreinte du texte	quiconque a le PDF : le destinataire, sur la page de vérification ; l'émetteur, dans ses archives ; un arbitre	toute modification du texte, y compris de ce qui n'est pas dans les champs
```

D'où une règle pour les modèles : **mettre dans les champs ce qu'on falsifie**. Pour une facture ou un devis, le numéro, le montant et l'IBAN ; pour un reçu fiscal, le donateur, le montant et l'année ; pour une attestation, la personne et l'objet.

# Le format

## Le contenu du code QR

Le code QR porte une adresse de vérification ; les données sont dans le **fragment** (après `#`), que le navigateur n'envoie jamais au serveur : markpage.org ne voit pas les factures qu'on vérifie.

```ebnf
sealUrl = "https://markpage.org/v#", payload, ".", signature ;
payload = base64url ;
signature = base64url ;
```

`payload` encode les octets JSON du sceau ; `signature`, la signature Ed25519 de ces octets (64 octets). Les octets signés sont exactement ceux de `payload`, décodés : le vérificateur vérifie ces octets, puis les lit. Il n'y a donc pas de forme canonique du JSON à définir.

```json
{
  "v": 1,
  "iss": "assa-azekka.fr",
  "kid": "2026-1",
  "t": "2026-12-11T14:32:00+01:00",
  "f": [["Facture", "2026-042"], ["Date", "11 décembre 2026"], ["Client", "M. Jean Dupont"],
        ["Montant", "340,00 €"], ["IBAN", "FR76 3000 4000 0312 3456 7890 143"]],
  "h": "q1X8w0Pq0n4y8tqYp5Jm1Hc2dJ0yQe7m0w4k2v9sZ3A"
}
```

`iss` est le domaine de l'émetteur, `kid` la clé employée, `t` l'heure du scellement, `f` les champs, `h` l'empreinte du texte (base64url, 32 octets). Un sceau comme celui-ci tient en 400 caractères environ : un code QR de version 15, avec une correction d'erreur moyenne, soit à peu près 3 cm de côté à l'impression. Le code est rendu en SVG, net à toute taille, avec une légende lisible : « Vérifier ce document : markpage.org/v — émetteur assa-azekka.fr ».

## La clé publiée

L'émetteur publie ses clés publiques à une adresse fixe de son domaine, en HTTPS :

```json
{
  "format": "markpage-seal-keys",
  "version": 1,
  "issuer": "assa-azekka.fr",
  "name": "Association ASSA-AZEKKA",
  "keys": [
    { "kid": "2026-1", "alg": "Ed25519", "x": "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo", "from": "2026-12-01" },
    { "kid": "2025-1", "alg": "Ed25519", "x": "…", "from": "2025-01-15", "until": "2026-11-30" }
  ],
  "revoked": [
    { "h": "…", "date": "2026-12-20", "reason": "facture annulée, remplacée par 2026-051" }
  ]
}
```

- **L'adresse** : `https://<domaine>/.well-known/markpage-seal.json`. Le site doit permettre sa lecture depuis une autre origine (en-tête `Access-Control-Allow-Origin: *`), ce que fait GitHub Pages ; une association sans domaine peut employer le sien (`assa-azekka.github.io`).
- **Les clés anciennes restent publiées** avec leur période (`from`, `until`) : un document scellé en 2025 reste vérifiable après le changement de clé. Une clé volée reçoit un `until` à la date du vol ; ce qui a été scellé après est refusé.
- **La révocation d'un document** se fait par son empreinte : une facture annulée, un reçu émis par erreur.
- `name` est ce que l'émetteur dit de lui-même ; le vérificateur l'affiche, mais l'identité vérifiée est le **domaine**.

# Sceller

**Dans le document.** Le modèle déclare les champs (`seal:` dans le front matter) et réserve la place du code QR par un bloc `seal`, à côté de la signature ou dans le pied de la dernière page :

````markdown
```seal
```
````

Rendu sans clé (l'aperçu, un brouillon), le bloc montre un cadre gris « sceau : document non scellé ». Scellé, il réserve un carré blanc pour le code QR et écrit sa légende (« Vérifier ce document : markpage.org/v — émetteur assa-azekka.fr »), qui fait partie du texte haché. Un document qui a des champs mais pas de bloc reçoit le sceau en bas de sa dernière page.

**Avec le CLI**, d'abord :

`markpage seal keygen --issuer assa-azekka.fr`
:   crée la paire de clés : la clé privée, chiffrée par une phrase de passe (PKCS#8 chiffré), et le fichier `markpage-seal.json` à publier sur le domaine.

`markpage pdf facture-2026-042.md --seal cle-assa.pem`
:   demande la phrase de passe, rend le PDF, en hache le texte, signe, et tamponne le code QR ; ajoute une ligne au registre s'il est donné (`--register`).

`markpage seal verify <adresse | fichier.pdf>`
:   vérifie un sceau ; avec un PDF, lit le code QR qu'il contient, et recalcule l'empreinte de son texte.

`markpage seal text <fichier.pdf>`
:   affiche le texte normalisé d'un PDF et son empreinte : pour comprendre un échec de vérification, ou comparer avec un autre extracteur.

```algorithm "Sceller un document"
Input: la source m, la clé privée k (identifiant kid), le domaine iss
Output: le PDF scellé
f ← les champs de seal, dans l'ordre du front matter
if f est vide then échouer : « rien à afficher au vérificateur » end
P ← rendre m, la place du code QR réservée et sa légende écrite
h ← H(P)
p ← UTF8(JSON{v: 1, iss, kid, t: maintenant, f, h})
s ← Ed25519.sign(k, p)
u ← "https://markpage.org/v#" ‖ base64url(p) ‖ "." ‖ base64url(s)
tamponner dans P le code QR de u, en tracés, à la place réservée
if H(P) ≠ h then échouer : « le tamponnage a changé le texte » end
ajouter (t, f, h) au registre, s'il y en a un
return P
```

**Le registre.** Dans le dépôt des documents émis (`assa-azekka/documents`), un fichier `seals.jsonl` reçoit une ligne par document scellé : l'heure, les champs, l'empreinte. Le PDF scellé est rangé à côté de sa source : c'est lui l'archive, puisque l'empreinte est celle de son texte. L'association sait ainsi ce qu'elle a émis, retrouve le document d'un sceau qu'on lui présente, et repère un numéro de facture employé deux fois.

**Dans l'application**, ensuite : la clé privée est importée une fois sur le poste du trésorier et gardée dans le navigateur comme clé WebCrypto **non exportable** (aucun script ne peut la lire, mais une page de markpage.org peut s'en servir) ; *Exporter ▸ PDF scellé* demande une confirmation à chaque document.

**Dans une action GitHub**, enfin : on pousse `facture-2026-042.md` dans le dépôt des documents, l'action rend, scelle, dépose le PDF à côté, et tient le registre. La clé privée est un secret du dépôt.

La clé privée n'est **jamais** dans le magasin de styles, que tous les postes lisent.

# Vérifier

```algorithm "Vérifier un sceau"
Input: l'adresse u lue dans le code QR
Output: le verdict, les champs, le domaine de l'émetteur
(p, s) ← le fragment de u, coupé au point, décodé
lire v, iss, kid, t, f, h dans p ; if v est inconnu then « format inconnu » end
K ← lire https://iss/.well-known/markpage-seal.json
if K est illisible then « clé de l'émetteur introuvable » end
c ← la clé kid de K ; if c manque or t hors de [c.from, c.until] then « clé inconnue ou périmée » end
if non Ed25519.verify(c.x, p, s) then « sceau falsifié » end
if h est dans K.revoked then « document révoqué », avec la raison end
« authentique » : afficher iss en grand, puis f, t, et K.name
if un PDF P est déposé then
  if H(P) = h then « le texte de ce PDF est celui qui a été scellé » else « ce PDF n'est pas le document scellé » end
end
```

- **La page de vérification** est statique, sur markpage.org (`/v`). Elle vérifie dans le navigateur, avec WebCrypto (Ed25519 est disponible dans les navigateurs actuels ; à défaut, une implémentation JavaScript auditée). Elle n'envoie rien à markpage.org ; seul le domaine de l'émetteur reçoit une requête, pour sa clé.
- **Le domaine de l'émetteur est affiché en premier, en grand**, avant les champs : c'est lui qui est vérifié.
- **Le PDF déposé** : la même page accepte qu'on y dépose le PDF reçu ; elle en extrait le texte avec pdf.js, le normalise, et compare l'empreinte à celle du sceau. Le PDF ne quitte pas le navigateur. Un destinataire qui ne veut pas faire confiance à markpage peut refaire le calcul avec `pdftotext -raw`, la normalisation et `sha256sum`.
- **Un échec explique ce qu'il peut** : il ne sait pas *ce qui* a changé (il n'a que l'empreinte), mais il distingue un sceau falsifié, une clé inconnue et un texte différent.
- `markpage seal verify` fait de même en ligne de commande ; avec `--offline` et un fichier de clés local, sans réseau.

# Ce que le sceau garantit, et ce qu'il ne garantit pas

Le sceau garantit que **le détenteur de la clé publiée par ce domaine a émis ces champs et ce texte**, à l'heure dite. Les risques restants :

```tsv
Risque	Ce qui se passe	Parade
un domaine ressemblant	le faussaire publie sa propre clé sur assa-azekka-asso.fr, et son sceau se vérifie	le domaine affiché en premier ; le vrai domaine imprimé en clair sur le document et connu des partenaires
un faux vérificateur	le code QR mène à une page qui imite markpage.org et dit toujours « authentique »	vérifier que l'adresse ouverte est bien markpage.org ; à terme, une application qui lit le code elle-même
un sceau recopié	le faussaire colle le sceau d'une vraie facture sur une fausse	les champs ne correspondent plus : d'où le numéro, le montant et l'IBAN dans les champs
une modification hors des champs	une ligne de la facture changée, le reste identique	invisible au scan ; décelée en déposant le PDF, dont l'empreinte du texte ne correspond plus
le texte caché	le faussaire rend invisible le texte d'origine (« 340,00 ») et dessine « 840,00 » par-dessus en tracés ; l'extraction donne toujours le texte d'origine, et l'empreinte correspond	les champs : le montant scellé ne correspond pas au montant visible ; d'où le montant dans les champs
une image changée	le logo ou un tampon scanné remplacé	non couvert ; ce qui compte s'écrit en texte
le vol de la clé privée	le voleur scelle ce qu'il veut	la phrase de passe ; la clé close par until à la date du vol, une nouvelle clé publiée ; le registre montre ce qui a vraiment été émis
le domaine perdu	l'association ne renouvelle pas son domaine, quelqu'un le rachète	tenir son domaine ; à défaut, les sceaux anciens ne se vérifient plus
```

Le sceau n'a pas de statut juridique propre : ce n'est pas un cachet électronique au sens d'eIDAS. C'est une preuve technique, comme l'est un 2D-Doc pour son lecteur, qui s'ajoute au document sans en changer la nature.

# Le sceau et la signature PAdES

```tsv
	Sceau (code QR signé)	Signature PAdES
Certificat	aucun : la confiance vient du domaine	acheté auprès d'une autorité reconnue (AATL, liste de confiance européenne)
Vérification	n'importe quel téléphone	Acrobat Reader, ou l'outil DSS de la Commission européenne
Sur papier	oui	non
Ce qui est couvert	les champs ; tout le texte affiché, par l'empreinte, PDF en main	chaque octet du PDF
Valeur juridique	preuve technique	cachet électronique avancé ou qualifié (eIDAS)
Coût	nul	le certificat, chaque année
```

Les deux se combinent : on peut sceller puis signer le même PDF, le sceau pour tout le monde, la signature pour qui en a besoin juridiquement. La signature PAdES fera l'objet d'une phase ultérieure (le CLI avec un certificat local, puis la signature à distance par l'API du Cloud Signature Consortium).

Ni l'un ni l'autre ne fait d'une facture une **facture électronique** au sens de la réforme française (Factur-X, UBL ou CII, transmise par une plateforme agréée), obligatoire pour les assujettis à la TVA ; une association non assujettie n'y est pas soumise.

# Décisions et points ouverts

Décisions proposées :

```tsv
Question	Proposition	Raison
L'identité de l'émetteur	son nom de domaine, où il publie sa clé	pas d'autorité de certification ni de coût ; un domaine se connaît et se vérifie
L'algorithme	Ed25519	clés et signatures courtes (32 et 64 octets), donc un petit code QR ; disponible dans WebCrypto
Ce qui est signé	les octets exacts du payload : les champs, l'heure, l'empreinte du texte	pas de forme canonique du JSON à définir
L'empreinte	SHA-256 du texte du PDF, extrait dans l'ordre d'écriture et normalisé	le destinataire la vérifie avec le seul PDF ; trois extracteurs indépendants concordent
Le code QR	tamponné en tracés après le calcul de l'empreinte	pas de circularité : il n'est pas du texte
Les espaces	gardées, ramenées à une seule	les supprimer confondrait des tableaux différents
Les champs	déclarés par le document (seal: dans le front matter), fixés par le modèle	l'émetteur choisit ce que le destinataire doit comparer
La vérification	une page statique de markpage.org, les données dans le fragment de l'adresse	rien n'est envoyé à markpage.org ; aucun compte
La clé privée	chez le trésorier (CLI, puis navigateur non exportable), ou secret d'une action GitHub ; jamais dans le magasin	le magasin est lu par tous les postes
```

Points ouverts :

- **Le nom.** « Sceau » (`seal`), ou « cachet », que eIDAS emploie déjà pour autre chose.
- **Le vérificateur** : sur markpage.org seulement (neutre, connu), ou aussi sur le domaine de l'émetteur (plus parlant pour le destinataire, mais une page de plus à héberger).
- **Le format du payload** : JSON, lisible, ou CBOR, plus court (un code QR plus petit).
- **Déceler le texte caché.** La page de vérification pourrait refuser un PDF dont du texte est invisible (mode de rendu 3) ou recouvert, ce que markpage ne produit jamais : cela fermerait l'attaque du texte caché. À évaluer avec pdf.js.
- **La stabilité des extracteurs** dans la durée : une suite de tests qui hache le corpus de markpage avec Poppler et pdf.js, à chaque nouvelle version de l'un ou de l'autre.
- **Une application de vérification** qui lit le code QR elle-même, contre les faux vérificateurs.

# Phases

```tsv
Phase	Contenu	Ce qu'on peut faire ensuite
1. Sceller et vérifier	le bloc seal et les champs ; l'extraction, la normalisation et le tamponnage ; markpage seal keygen, pdf --seal, seal verify, seal text ; la page markpage.org/v, avec le dépôt du PDF ; le fichier de clés et la révocation ; la suite de tests des extracteurs	une association scelle ses factures et ses reçus depuis le CLI ; n'importe qui les vérifie avec un téléphone, et tout leur texte avec le PDF
2. Le registre et l'application	seals.jsonl dans le dépôt des documents ; la clé non exportable dans le navigateur ; Exporter ▸ PDF scellé ; l'action GitHub	le trésorier scelle depuis markpage.org ou en poussant un document
3. PAdES	la signature du PDF avec un certificat, locale puis à distance (API CSC)	un cachet électronique au sens d'eIDAS, pour qui en a besoin
```
