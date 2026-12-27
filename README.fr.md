<div align="center">

<img src="plugin/.claude-plugin/icon.png" width="80" alt="">

# TraceCoach

**Vois ce que Claude Code fait vraiment, où partent tes limites, et comment mieux l'utiliser.**

[Installer](#installer) · [Ce que tu peux faire](#ce-que-tu-peux-faire) · [Commandes](#commandes) · [Vie privée](#vie-privée) · [English version](README.md)

</div>

![Une conversation en graphe : l'agent, son modèle, ses outils et son sous-agent, avec le prix de chacun et la sortie d'une commande en échec](docs/live.fr.png)

Claude Code va vite, et presque tout se passe hors de ta vue. TraceCoach lit les traces qu'il garde déjà sur ton ordinateur et les montre dans une page web :

- **Que s'est-il passé ?** Chaque commande, fichier et sous-agent, en direct, avec son entrée et sa sortie.
- **Qu'est-ce que ça a consommé ?** Le prix de chaque étape, et ce qui a rempli tes limites de 5 heures et de la semaine.
- **Comment faire mieux ?** Des conseils concrets, tirés de tes propres conversations. Tu les acceptes ou non, et tu peux les annuler.

Gratuit et open source, en français et en anglais. Tes traces sont analysées sur ton ordinateur : [pas de compte TraceCoach, pas de télémétrie](#vie-privée).

> **Version bêta.** L'outil est testé et utilisé tous les jours, mais il est jeune : quelque chose peut casser ou changer. [Dis-nous](https://github.com/mahjoub10/tracecoach/issues) ce qui ne va pas.
>
> Projet indépendant, sans lien avec Anthropic.

## Installer

Il faut [Claude Code](https://code.claude.com/docs) et [Node.js](https://nodejs.org) 22 ou plus récent, sur macOS, Linux ou Windows.

**1.** Dans Claude Code, tape ces trois lignes, une par une :

```
/plugin marketplace add mahjoub10/tracecoach
/plugin install coach@tracecoach
/reload-plugins
```

**2.** Ouvre la page :

```
/coach:open
```

C'est tout : tes anciennes conversations y sont déjà.

<details>
<summary><b>Sans le plugin</b>, depuis n'importe quel terminal</summary>

```
npx github:mahjoub10/tracecoach
```

Tu as la page web, sans les commandes `/coach:`.

</details>

<details>
<summary><b>Dans VS Code ou Cursor</b></summary>

L'extension affiche la page dans un onglet et tes limites dans la barre d'état. Elle n'a pas besoin de Node. Télécharge `tracecoach.vsix` depuis les [versions publiées](https://github.com/mahjoub10/tracecoach/releases), puis :

```
code --install-extension tracecoach.vsix
```

Avec Cursor, remplace `code` par `cursor`. Les commandes `/coach:` viennent seulement avec le plugin.

</details>

## Ce que tu peux faire

### Comprendre pourquoi une commande a échoué

Clique sur une étape pour voir ce que l'outil a reçu et ce qu'il a rendu. Cherche dans le graphe, garde seulement les échecs ou les étapes coûteuses, ou rejoue toute la conversation avec un curseur.

![L'entrée et la sortie d'un test en échec, dans une fenêtre](docs/call.fr.png)

### Savoir ce qu'il reste, et quoi faire maintenant

L'accueil montre tes deux limites, si tu tiendras jusqu'à leur remise à zéro, et le changement le plus utile à faire.

![Accueil : il reste 42 % de la limite de 5 heures, et un conseil](docs/home.fr.png)

### Trouver où partent tes limites

Une longue conversation est relue à chaque étape, et c'est souvent ce qui coûte le plus. Vois la part de chaque cause, conversation et modèle.

![Consommation de la semaine, répartie par cause](docs/usage.fr.png)

### Corriger ta configuration sans risque

Chaque conseil dit ce qui a été trouvé, ce que tu gagnerais et ce qui sera écrit exactement. « Accepter » l'installe, « Annuler » le retire.

![Améliorer : une liste de conseils, avec un bouton Accepter](docs/improve.fr.png)

<details>
<summary><b>Tout ce qu'il y a dans la page</b></summary>

| Page               | Ce que tu y trouves                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Accueil**        | Ce qu'il reste de tes limites, à quel rythme, et la chose à faire maintenant                                                                 |
| **En direct**      | Le graphe, ce qui remplit le contexte, le prix de chaque message, les fichiers touchés, et des conseils sur cette conversation               |
| **Historique**     | Cherche ce qui a été dit ou lancé, donne la commande pour reprendre, et prévient avant que Claude Code efface les anciennes conversations    |
| **Consommation**   | Ta dépense par cause, conversation et modèle, et ce qui tournait quand une limite a monté                                                    |
| **Améliorer**      | Un verdict sur le coût, le contexte, la vitesse, la fiabilité, la sécurité et la mémoire, puis un plan, et un tableau avant / après          |
| **Boîte à outils** | Tous les outils, serveurs MCP, skills, sous-agents, plugins, hooks et fichiers de mémoire de cet ordinateur, avec leur nombre d'utilisations |
| **Comprendre**     | Comment marche Claude Code, et ton niveau selon 12 bonnes pratiques contrôlées sur tes propres conversations                                 |

Tu peux aussi parler à Claude depuis « En direct » : envoie une demande, puis autorise ou refuse chaque action. L'interrupteur « Auto » le laisse agir sans demander : Claude Code bloque alors ce qu'il juge risqué, sans garantie. Une conversation du terminal continue en copie : l'originale ne change pas.

Cmd+K ou Ctrl+K pour aller partout. Thèmes clair et sombre. Fonctionne sur un écran étroit.

</details>

## Commandes

Commence par ces trois-là :

| Commande        | Ce qu'elle fait                                                                      |
| --------------- | ------------------------------------------------------------------------------------ |
| `/coach:open`   | Ouvre la page web, sur ta conversation                                               |
| `/coach:review` | Ton niveau, tes limites et un seul conseil                                           |
| `/coach:replay` | Raconte ton dernier message étape par étape : pourquoi, combien, comment faire mieux |

Puis, selon tes besoins :

| Commande             | Ce qu'elle fait                                                                   |
| -------------------- | --------------------------------------------------------------------------------- |
| `/coach:limits`      | Où sont parties tes limites de 5 heures et de la semaine                          |
| `/coach:find redis`  | Retrouve une ancienne conversation et donne la commande pour la reprendre         |
| `/coach:fix`         | Propose des corrections de ta configuration, à accepter une par une et annulables |
| `/coach:remember`    | Garde une consigne durable en mémoire, pour ce projet ou pour tous                |
| `/coach:challenge`   | Une habitude à tenir sur trois conversations, vérifiée dans tes traces            |
| `/coach:learn cache` | Explique une notion avec un exemple tiré de ta conversation                       |
| `/coach:settings`    | Langue, budget du jour, textes complets                                           |

**Est-ce que ça consomme mon quota ?** Oui, chaque commande compte comme un message normal. La page web est gratuite, sauf « Analyse par Claude », « Essayer » et les demandes que tu envoies depuis la page.

Le plugin te prévient aussi quand une conversation devient lourde (100 k, 200 k et 400 k tokens) ou quand ton budget du jour est presque dépensé. Ces rappels ne coûtent aucun token.

## Vie privée

- **L'analyse est locale.** Pas de compte TraceCoach, pas de télémétrie. La page n'est servie qu'à toi, sur `127.0.0.1`.
- **Tes conversations sont lues, jamais modifiées.** Ta configuration change seulement quand tu acceptes une correction.
- **Certaines fonctions passent par Claude Code, qui communique avec Anthropic.** Les commandes `/coach:` lui donnent des chiffres et de courts extraits de tes messages et commandes. « Analyse par Claude » lui donne aussi les titres de tes conversations et le laisse lire le dossier du projet. « Essayer » et les demandes envoyées depuis la page lancent Claude aussi. TraceCoach lui demande aussi tes limites, sans appeler de modèle.
- **Les mots de passe et clés reconnaissables sont masqués** dans les textes affichés. C'est une aide, pas une garantie. Si tu actives les textes complets dans les réglages, rien n'est masqué : des secrets peuvent apparaître en clair.

Ce qui est lu et écrit, en détail : [SECURITY.md](SECURITY.md) (en anglais).

## Bon à savoir

**Les prix sont-ils une facture ?** Pas avec un abonnement. Ce sont les tokens lus dans les traces × le tarif public de l'API (`src/engine/pricing.ts`, relevé le 2026-12-25) : la meilleure mesure disponible de ce que chaque chose consomme. Un outil est gratuit en soi : on lui attribue la réponse du modèle qui l'a demandé, partagée entre les outils de cette réponse.

**Quelles sont les limites de cet outil ?**

- Les traces de Claude Code sont un format interne, non documenté : une mise à jour peut casser la lecture.
- L'abonnement et ses limites viennent d'une fonction expérimentale de Claude Code.
- Anthropic ne publie pas le calcul des limites. La part de chaque cause est une estimation basée sur le prix.
- Seule la norme du coût par jour vient d'Anthropic. Les autres seuils et le niveau sont des repères choisis pour ce projet.
- Seules les conversations de cet ordinateur sont vues, pas claude.ai ni tes autres machines.

**Comment le mettre à jour ?** Claude Code ne met pas à jour seul les plugins externes. Tape `/plugin`, ouvre « Marketplaces », choisis `tracecoach` et active la mise à jour automatique.

**Comment l'enlever ?** Annule d'abord les corrections dont tu ne veux plus, dans la page « Améliorer » ou avec `/coach:fix`. Puis tape `/plugin uninstall coach@tracecoach` et supprime le dossier `~/.tracecoach`.

## Contribuer

Idées, bugs et corrections sont les bienvenus : voir [CONTRIBUTING.md](CONTRIBUTING.md) (en anglais). Ne joins jamais une vraie trace à un signalement : elle contient tes conversations.

Licence [MIT](LICENSE).
