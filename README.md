# Faisceau UI

Faisceau UI est une bibliothèque de composants DOM accessibles pour navigateurs modernes. Elle associe les machines d'état de [Zag.js](https://zagjs.com/) à [`@lilian1315/create-element`](https://github.com/lilian1315/create-element) et [`faisceau`](https://github.com/lilian1315/faisceau), sans dépendre d'un framework. Son apparence s'inspire de shadcn/ui, avec des styles Sass compilés en CSS, les icônes open source de [Lucide](https://lucide.dev/) et des classes internes préfixées par `fui-`.

La bibliothèque fournit actuellement Select, Combobox, Checkbox, Collapsible, Tooltip, Dialog, Drawer et
Toast. Chaque composant peut construire son propre DOM ou adopter un markup HTML déjà présent.

## Architecture

Le monorepo contient deux bibliothèques publiées sous un nom non scopé sur npm :

- `faisceau-zag` : pont générique entre une machine
  Zag, les valeurs réactives Faisceau et des éléments DOM. Il gère le cycle de vie, les mises à
  jour et l'application réactive des props Zag. Son sous-chemin `faisceau-zag/anatomy` fournit le
  runtime JSX et l'assembleur d'anatomies décrites de façon inerte.
- `faisceau-ui` sur npm : composants, markup et styles. Il
  utilise le pont précédent et une machine Zag dédiée pour chaque composant lorsqu'elle existe.
  Select est le premier composant dont l'anatomie est décrite en TSX une seule fois pour `create*`
  et `enhance*` ; les autres conservent pour l'instant leur construction impérative.

Le package privé `storybook` documente les variantes construites et enhancées.

L'anatomie de Select vit dans `src/select/anatomy.tsx` avec
`/** @jsxImportSource faisceau-zag/anatomy */`. Ce runtime transforme le TSX en description
inspectable : classes, métadonnées d'adoption, getters `bind` typés, texte réactif `text`/`hidden`,
contenu initial `buildText`, lignes répétées `rows`, hooks `setup` différés et références `ref`.
Aucun callback n'est exécuté pendant la description, et aucune métadonnée ne devient un attribut
DOM. L'assembleur choisit l'élément final de chaque partie, monte les enfants autour des parties
adoptées, installe les bindings puis démarre la machine.

## Installation

```bash
pnpm add faisceau-ui
```

Importer un composant suffit, sa feuille de styles est incluse automatiquement
avec le JavaScript (chaque entrée importe son SCSS, compilé vers `dist/styles/`
pendant le build) :

```ts
import { createSelect } from 'faisceau-ui/select'
```

Les sources Sass vivent dans `src/styles/` : un fragment par composant, la base
partagée (`base.scss`), la liste partagée de la Combobox (`listbox.scss`) et les
partiels internes (`_tokens.scss`, `_mixins.scss`). Les consommateurs équipés de
Sass peuvent aussi reprendre ces sources pour construire une variante.

Chaque composant est également disponible depuis son sous-chemin, par exemple
`faisceau-ui/select`, `faisceau-ui/collapsible`, `faisceau-ui/dialog` ou
`faisceau-ui/toast`.

Pour utiliser directement le pont de bas niveau (y compris son runtime d'anatomie) :

```bash
pnpm add faisceau-zag @zag-js/vanilla faisceau
```

Le pont suit l'adapter Vanilla officiel et déclare ses runtimes en peer dependencies. Cette
Le pont suit l'adapter Vanilla officiel. Cette
version utilise Zag `2.0.0-next.4` et Faisceau 0.4.2. Le projet cible uniquement les navigateurs
modernes ; le rendu serveur ne fait pas partie de son contrat.

## Créer un Select

`createSelect` construit le markup avec `@lilian1315/create-element`. Le contrôleur reste arrêté jusqu'à son montage :

```ts
import { createSelect } from 'faisceau-ui/select'

const select = createSelect({
  label: "Mode d'affichage",
  placeholder: 'Choisir un mode',
  clearable: true,
  name: 'display-mode',
  items: [
    { value: 'simple', label: 'Simple' },
    { value: 'expert', label: 'Expert' },
    { value: 'legacy', label: 'Historique', disabled: true },
  ],
})

select.mount(document.querySelector('#app')!)
```

Chaque item est un objet `{ value, label, disabled? }`. `items` accepte aussi un getter suivi
par Faisceau : ses changements republient la liste comme `setItems()`. `label` est facultatif et
accepte `null` : un texte vide ou blanc ne génère aucun label, tandis qu'un label issu du markup
enhancé est toujours adopté. Les options suivent Zag
`2.0.0-next.4` : `multiple`, `defaultValue`, `value`, `onValueChange`, `disabled`, `readOnly`,
`required`, `invalid`, `deselectable`, `loopFocus`, `closeOnSelect` et `positioning`.

Références : [machine v2](https://github.com/chakra-ui/zag/tree/v2/packages/machines/select/src),
[démo du site](https://github.com/chakra-ui/zag/blob/v2/website/demos/select.tsx).

## Créer une Combobox

La Combobox filtre par défaut les libellés sans tenir compte de la casse. Une fonction `filter` permet de remplacer ce comportement.

```ts
import { createCombobox } from 'faisceau-ui'

const combobox = createCombobox({
  label: 'Commande',
  placeholder: 'Rechercher une commande',
  emptyLabel: 'Aucun résultat',
  items: [
    { value: 'build', label: 'Build' },
    { value: 'test', label: 'Test' },
    { value: 'deploy', label: 'Déployer', disabled: true },
  ],
})

combobox.mount(document.querySelector('#app')!)
```

## Collections dynamiques

Les sous-modules `faisceau-ui/combobox` et `faisceau-ui/select` exposent `collection()`,
la fabrique de collections Zag spécialisée pour les objets `FuiItem` (`value`, `label`,
`disabled`, `description`, `group`). Ils sont aussi accessibles via les exports nommés
`combobox` et `select` de `faisceau-ui`.

```ts
import * as combobox from 'faisceau-ui/combobox'
import * as select from 'faisceau-ui/select'

const initial = combobox.collection({
  items: [{ value: 'fr', label: 'France' }],
})
const search = combobox.createCombobox({ label: 'Pays', items: initial }).mount(target)
const picker = select.createSelect({ label: 'Pays', items: initial }).mount(otherTarget)

const next = initial.setItems([
  { value: 'fr', label: 'France', group: 'Europe' },
  { value: 'be', label: 'Belgique', group: 'Europe' },
])
search.setItems(next)
picker.setItems(next)
```

La propriété `items` et la méthode `setItems()` acceptent un tableau d'objets ou de chaînes,
ou une collection Zag. Un tableau est automatiquement converti en collection ; une collection
fournie est utilisée directement avec ses mappings. `setItems()` remplace la source complète et fonctionne également avant
`mount()` ou après `enhance*()`. Les méthodes Zag comme `setItems()`, `append()` et `remove()`
renvoient une nouvelle collection ; transmettre ce résultat à `setItems()`.
Ne pas modifier `collection.items` en place.

Si plusieurs éléments ont le même identifiant de sélection, seul le premier est conservé et un avertissement
est émis dans la console pour chaque occurrence ignorée. Cette règle s'applique aussi aux
valeurs produites par `itemToValue` et aux options natives adoptées, sans modifier la collection fournie.

### Identité des options

En mode enhancement, `data-id` permet de séparer l'identifiant de sélection de la valeur soumise :

```html
<option data-id="delivery-home" value="standard">Livraison à domicile</option>
<option data-id="delivery-pickup" value="standard">Livraison en point relais</option>
```

Zag, `value`, `defaultValue`, les callbacks et `api.setValue()` utilisent ici `delivery-home`
ou `delivery-pickup`. Le formulaire soumet toujours `standard`. L'attribut HTML `id` n'est
pas utilisé comme identité des options. Sans `data-id`, `value` reste l'identifiant.

Le même modèle est disponible à la création et dans `setItems()` :

```ts
controller.setItems([
  { id: 'delivery-home', value: 'standard', label: 'Livraison à domicile' },
  { id: 'delivery-pickup', value: 'standard', label: 'Livraison en point relais' },
])
```

L'identifiant reste stable si la valeur soumise change. Plusieurs options peuvent soumettre
la même valeur si leurs identifiants sont distincts. En sélection multiple, `FormData.getAll()`
conserve ces valeurs répétées. Le filtrage, le reset et la restauration du markup conservent
cette distinction. Les collections personnalisées conservent leur mapping `itemToValue` ;
avec un `id` explicite, `value` reste la valeur soumise.

### Sélection des valeurs identiques

Combobox propose `selectSameValue`, **activé par défaut**. Sélectionner une option sélectionne
aussi les options activées ayant la même valeur soumise, même si leurs `data-id` diffèrent.
Select n'applique pas cette règle : chaque `value` est unique dans sa liste, et les doublons
sont ignorés avec un avertissement console. Retirer une option en mode multiple, ou appeler `api.clearValue(id)`, retire tout
son groupe. Les éléments désactivés ne sont pas ajoutés automatiquement.

```ts
createSelect({
  label: 'Livraison',
  items: deliveryOptions,
  selectSameValue: false, // Sélection indépendante par identifiant
})
```

La règle s'applique aux valeurs initiales, aux interactions, à l'API, aux changements natifs
et au reset. Les callbacks reçoivent les identifiants et objets du groupe complet. En mode
contrôlé, la sélection ne change que si le consommateur accepte la nouvelle valeur.
Le regroupement utilise toujours la collection complète de Combobox, même pendant le filtrage.

En mode simple, un seul groupe de valeurs est sélectionné : toutes ses lignes sont marquées
comme sélectionnées et `api.value` contient leurs identifiants. Le `<select>` natif reste
simple et soumet une seule valeur. En mode multiple, il sélectionne toutes les options du
groupe et `FormData.getAll()` contient les valeurs répétées. Cette règle est ajoutée par
Faisceau UI ; les identifiants de collection Zag restent uniques.

L'affichage des sélections déduplique automatiquement les éléments ayant à la fois la même
valeur soumise et le même libellé : le texte de Select, le champ simple de Combobox et ses
pastilles n'affichent cette paire qu'une fois. Les libellés différents pour une même valeur,
ou identiques pour des valeurs différentes, restent distincts. Les identifiants sélectionnés,
les callbacks, les options natives et les valeurs de `FormData` restent complets. Cette règle
d'affichage s'applique aussi avec `selectSameValue: false` si les éléments sont explicitement
sélectionnés ; retirer une pastille fusionnée retire les identifiants qu'elle représente.

Le rendu conserve les lignes et options natives encore présentes par leur valeur, actualise
les libellés et groupes, et retire les sélections absentes de la nouvelle collection.
Le filtrage de Combobox dérive une collection de résultats sans retirer les options du
`<select>` natif ni les sélections. En mode enhancement, `destroy()` de Combobox restaure les
options et groupes d'origine en conservant la valeur courante lorsqu'elle existe dans ce markup ;
Select conserve au contraire les options courantes et ne restaure que les attributs qu'il a
modifiés.
La propriété `collection` et la méthode `setCollection()` sont remplacées par cette API unique.

## Groupes

Les options de Combobox acceptent `group: 'Europe'` : les options consécutives du
même groupe partagent un libellé accessible et un `<optgroup>` natif. Les options sans `group`
restent indépendantes, dans l'ordre fourni. Par exemple :

```ts
items: [
  { value: 'fr', label: 'France', group: 'Europe' },
  { value: 'be', label: 'Belgique', group: 'Europe' },
  { value: 'jp', label: 'Japon', group: 'Asie' },
]
```

`enhanceCombobox` reprend les libellés des `<optgroup>` existants et
respectent leur état `disabled`. Combobox rend les groupes avec des résultats pendant le filtrage ;
`setItems()` permet aussi de modifier les groupes en conservant les options retenues.
Les classes d'anatomie sont `fui-select-item-group`, `fui-select-item-group-label`,
`fui-select-item-group-list` et leurs équivalents `fui-combobox-*`.

Si une collection définit `groupBy` ou `groupSort`, le rendu et les options natives suivent
l'ordre de `collection.group()`, comme la navigation au clavier de Zag.

## Sélection multiple

Les deux composants acceptent `multiple: true`. Un Select affiche les libellés sélectionnés dans son trigger et garde sa liste ouverte pour permettre plusieurs choix. Une Combobox affiche chaque valeur sélectionnée sous forme de pastille retirable et vide son champ après une sélection afin de poursuivre la recherche.

```ts
createSelect({
  label: 'Pays',
  name: 'countries',
  multiple: true,
  defaultValue: ['fr', 'be'],
  items: [
    { value: 'fr', label: 'France' },
    { value: 'be', label: 'Belgique' },
    { value: 'ch', label: 'Suisse' },
  ],
}).mount(document.querySelector('#countries')!)

createCombobox({
  label: 'Villes',
  name: 'cities',
  multiple: true,
  getRemoveLabel: (item) => `Retirer ${item.label}`,
  items: [
    { value: 'paris', label: 'Paris' },
    { value: 'lyon', label: 'Lyon' },
    { value: 'lille', label: 'Lille' },
  ],
}).mount(document.querySelector('#cities')!)
```

En mode enhance, l'attribut HTML natif suffit : `<select multiple>`. Les options portant `selected` deviennent les valeurs initiales. Pour récupérer toutes les valeurs d'un formulaire, utilisez `new FormData(form).getAll(name)`.

## Formulaires HTML natifs

Select et Combobox gardent un véritable `<select>` dans le document : visible et adopté pour la Combobox, caché pour le Select. Le contrôle natif porte le `name`, participe à `FormData`, applique `required` et `disabled`, et retrouve sa valeur initiale lors de `form.reset()`. Pour une Combobox, la valeur soumise est bien la valeur de l'option, pas son libellé visible.

Une sélection effectuée depuis l'interface visuelle de la Combobox émet les événements natifs bouillonnants `input`, puis `change`, sur ce `<select>`. Les listeners déjà attachés à un markup amélioré continuent donc de fonctionner. Si la validation native échoue, le focus est transféré vers le trigger du Select ou le champ de la Combobox.

```ts
const form = document.querySelector<HTMLFormElement>('#profile')!

createCombobox({
  label: 'Ville',
  name: 'city',
  required: true,
  items: [
    { value: 'paris', label: 'Paris' },
    { value: 'lyon', label: 'Lyon' },
  ],
}).mount(form)

form.addEventListener('submit', (event) => {
  event.preventDefault()
  console.log(new FormData(form).get('city'))
})
```

## Améliorer un markup existant

Les fonctions `enhanceSelect`, `enhanceCombobox` et `enhanceCheckbox` adoptent un markup
existant minimal. Les classes `fui-*` restent le contrat d'anatomie : elles doivent être présentes
avant l'appel pour Combobox et Checkbox, et Select ajoute les siennes aux éléments natifs qu'il
adopte puis les restaure à la destruction. Le contrôle natif reste dans le document et conserve la
soumission, la validation et le reset du formulaire.

### Select existant

```html
<form id="settings">
  <div class="fui-select" id="mode-select">
    <label for="display-mode">Mode d'affichage</label>
    <select id="display-mode" name="display-mode">
      <option value="simple">Simple</option>
      <option value="expert" selected>Expert</option>
      <option value="legacy" disabled>Historique</option>
    </select>
  </div>
</form>
```

```ts
import { enhanceSelect } from 'faisceau-ui'

const select = enhanceSelect(document.querySelector<HTMLDivElement>('#mode-select')!, {
  required: true,
})
```

Le markup requis est strict : un conteneur `.fui-select` et un `<select>` natif en enfant direct,
avec un `<label>` direct facultatif. La structure est validée avant toute mutation ; plusieurs
labels, plusieurs contrôles natifs, un `<select>` imbriqué, un label qui référence un autre
contrôle ou un label en double sont refusés. Les items, la sélection initiale et les options
désactivées sont lus dans les options natives — les lignes `<li>` d'un ancien markup ne servent
jamais d'entrée. La structure d'options prise en charge est une liste plate ; les options
existantes ne sont réécrites qu'au démarrage si `items` est fourni explicitement, ou lorsque la
collection change via `setItems()`.

`enhanceSelect` ajoute les classes `.fui-field-label` et `.fui-select-native-select` et reprend
l'`id`/`name`/`required`/`disabled`/`multiple` du contrôle adopté, ce qui garde `FormData`, la
validation native et `form.reset()` opérationnels. Un label existant est toujours adopté et
conserve son contenu ; aucun label vide n'est généré. Sans label, le trigger conserve un nom
accessible explicite ou celui du contrôle natif (`aria-label`/`aria-labelledby`), et aucun renvoi
vers un label absent n'est créé.

L'identité du conteneur, du label, du `<select>` et des options survivantes est préservée : seule
l'interface visuelle (valeur, indicateur, bouton d'effacement optionnel, positioner, contenu,
popup, lignes d'items) est générée. À la destruction, la valeur courante et les options courantes
— y compris celles ajoutées par `setItems()` — restent en place ; les attributs et classes ajoutés
par l'amélioration sont restaurés.

### Combobox existante

```html
<div class="fui-combobox" id="command-combobox">
  <label class="fui-field-label">Commande</label>
  <select class="fui-combobox-native-select" name="command">
    <option value="" data-placeholder>Rechercher une commande</option>
    <option value="build">Build</option>
    <option value="test">Test</option>
  </select>
</div>
```

```ts
import { enhanceCombobox } from 'faisceau-ui'

const combobox = enhanceCombobox(document.querySelector<HTMLDivElement>('#command-combobox')!, {
  emptyLabel: 'Aucun résultat',
})
```

La saisie, le trigger, la liste filtrable et l'état vide sont générés ; seuls le conteneur
`.fui-combobox` et son `<select>` natif sont requis. Les options de même identifiant sont ignorées
après la première, avec un avertissement dans la console.
Les options `disabled` et les `<optgroup disabled>` sont reconnues ; la seule l'option vide
portant `data-placeholder` est réservée au placeholder.

## Checkbox

`createCheckbox` construit un contrôle relié à un véritable `input[type="checkbox"]`, compatible avec `FormData`, `required` et le reset natif :

```ts
import { createCheckbox } from 'faisceau-ui'

createCheckbox({
  label: 'Accepter les conditions',
  name: 'terms',
  required: true,
  value: 'accepted',
}).mount(document.querySelector('#terms')!)
```

Pour l'enhancement, le label, l'input natif et le contrôle visuel suffisent :

```html
<label class="fui-checkbox" id="newsletter">
  <input class="fui-checkbox-input" type="checkbox" name="newsletter" />
  <span class="fui-field-label">Recevoir la newsletter</span>
</label>
```

```ts
import { enhanceCheckbox } from 'faisceau-ui'

enhanceCheckbox(document.querySelector<HTMLLabelElement>('#newsletter')!, {})
```

## Collapsible

`createCollapsible` construit un disclosure accessible. `enhanceCollapsible` adopte une anatomie
existante composée de `.fui-collapsible-trigger`, `.fui-collapsible-trigger-text`,
`.fui-collapsible-indicator` et `.fui-collapsible-content`.

```ts
import { createCollapsible } from 'faisceau-ui'

createCollapsible({
  trigger: 'Réglages avancés',
  content: 'Options rarement utilisées',
  defaultOpen: false,
}).mount(document.body)
```

## Tooltip

`createTooltip` génère un bouton et son infobulle accessible. `enhanceTooltip` peut utiliser le `title` d'un trigger existant ; l'attribut est temporairement retiré pour éviter la double infobulle puis restauré par `destroy()`.

```ts
import { createTooltip, enhanceTooltip } from 'faisceau-ui'

createTooltip({ content: 'Créer un document', trigger: 'Créer' }).mount(document.body)
enhanceTooltip(document.querySelector<HTMLElement>('[title]')!)
```

## Dialog, Drawer et Toast

Dialog et Drawer acceptent le même modèle : la variante `create*` construit le panneau,
tandis que `enhance*` part d'un contenu existant portant la classe namespacée
`fui-dialog-content` ou `fui-drawer-content`.
Les triggers ne sont jamais possédés : chaque composant accepte un `triggerSelector`
dont tous les éléments correspondants ouvrent le panneau. Drawer utilise sa machine Zag dédiée :
il expose directement `swipeDirection`, les snap points, le grabber et une zone de swipe optionnelle.

```ts
import { createDialog, createDrawer, createToaster } from 'faisceau-ui'

createDialog({
  triggerSelector: '#ouvrir-profil',
  title: 'Profil',
  content: 'Contenu',
}).mount(document.body)
createDrawer({
  triggerSelector: '#ouvrir-filtres',
  title: 'Filtres',
  content: 'Contenu',
  swipeDirection: 'end',
  snapPoints: [0.5, 1],
  swipeArea: true,
}).mount(document.body)

const toaster = createToaster({ placement: 'bottom-end' }).mount(document.body)
toaster.store.success({ title: 'Enregistré', description: 'Les changements sont conservés.' })
```

## Thèmes et personnalisation

Le thème clair est appliqué par défaut. Le thème sombre s'active sur la page entière ou sur un sous-arbre :

```html
<html data-fui-theme="dark"></html>
```

Les couleurs, rayons, dimensions et durées sont exposés sous forme de variables `--fui-*` et peuvent être redéfinis localement :

```css
.my-form {
  --fui-color-ring: oklch(0.62 0.19 255);
  --fui-radius-md: 12px;
}
```

Toutes les classes appartenant à la bibliothèque commencent par `fui-`. Les attributs d'état et d'accessibilité ajoutés par Zag restent disponibles pour des ajustements ciblés.

## Cycle de vie

Les composants pilotés par une machine unique renvoient un contrôleur commun :

- `root` : élément racine du composant ;
- `api` : valeur réactive Faisceau en lecture seule contenant l'API Zag courante, accessible avec `controller.api.get()` ;
- `started` : indique si la machine a été démarrée ;
- `mount(target)` : ajoute un composant créé au DOM et le démarre ;
- `start()` : démarre un composant dont le DOM a été inséré manuellement ;
- `destroy()` : arrête les effets et écouteurs de façon idempotente.

`destroy()` retire le markup produit par une fonction `create*`. Pour une fonction `enhance*`, seuls les éléments générés sont retirés et le markup natif est restauré.

Le contrôleur Toast suit le même cycle de vie, mais expose `store` à la place de `api` afin de
créer, mettre à jour et fermer plusieurs notifications.

```ts
const select = createSelect({ label: 'Mode', items: ['Simple', 'Expert'] })

document.body.append(select.root)
select.start()

console.log(select.api.get().value)
select.destroy()
```

## Développement

Depuis la racine du monorepo :

```bash
# Installer et synchroniser le workspace Vite+
vp install

# Installer Chrome for Testing pour Vitest Browser (première utilisation)
vp exec playwright install chromium

# Formater, lint et vérifier les types
vp check

# Tester dans Chrome for Testing puis empaqueter toutes les bibliothèques
vp run -r test
vp run -r build

# Exécuter toute la validation
vp run ready

# Lancer le site de démonstration
vp run dev
```

Les scripts `build` des bibliothèques utilisent `vp pack`, la commande Vite+ destinée aux packages
publiables. Chaque build vérifie le manifeste npm avec Publint. Le workflow de publication accepte
les tags `faisceau-ui@<version>` et `faisceau-zag@<version>` après avoir vérifié que `package.json`
et le tag déclarent la même version.
