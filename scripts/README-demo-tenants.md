# FlotteManager — comptes et données de démonstration multi-sociétés

Le script `scripts/demo-tenants.ts` prépare un jeu de démonstration isolé du compte administrateur réel.

## Comptes provisionnés

| Compte | Rôle | Périmètre |
|---|---|---|
| `demo-platform-admin@flottemanager.test` | `admin` | Administration plateforme |
| `demo-manager-a@flottemanager.test` | `manager` | Société fictive A |
| `demo-fleet-a@flottemanager.test` | `fleet_manager` | Flotte principale de la société A |
| `demo-driver-a@flottemanager.test` | `driver` | Véhicule de la flotte principale A |
| `demo-manager-b@flottemanager.test` | `manager` | Société fictive B |
| `demo-fleet-b@flottemanager.test` | `fleet_manager` | Flotte principale de la société B |
| `demo-driver-b@flottemanager.test` | `driver` | Véhicule de la flotte principale B |

Chaque société possède deux flottes. Le gestionnaire de société voit le périmètre de sa société ; le gestionnaire de flotte est rattaché uniquement à sa flotte principale ; le chauffeur est lié à un enregistrement métier `drivers` et à son véhicule. Des véhicules, shifts clôturés, recettes et dépenses fictifs sont créés dans chaque société pour tester les pages opérationnelles et l'isolation entre A et B.

## Marquage et suppression

- Chaque utilisateur Auth porte `app_metadata.demo_seed=flottemanager-multitenant-v1` et `app_metadata.demo_role`.
- Les sociétés portent un marqueur réservé dans `registration_number` : `DEMO:flottemanager-multitenant-v1:CI-A` ou `...:CI-B`.
- Les sociétés, flottes et données opérationnelles sont supprimées uniquement à partir de ces marqueurs.
- Le script ne supprime jamais un utilisateur Auth qui ne porte pas exactement le marqueur attendu. Le compte administrateur réel n'est pas ciblé.
- Les mots de passe sont aléatoires et ne sont affichés qu'au moment du provisionnement. Ils ne sont ni enregistrés dans le dépôt ni envoyés par e-mail.

## Prérequis et exécution

À exécuter uniquement depuis un environnement de confiance (poste local sécurisé ou runner privé), jamais depuis le navigateur :

```sh
export SUPABASE_URL="https://<project-ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<secret stocké localement>"
export DEMO_TARGET_ENV="staging" # ou production, après validation
deno run --allow-env --allow-net scripts/demo-tenants.ts
```

Le mode par défaut ne fait qu'un contrôle de disponibilité du schéma. Il vérifie notamment les tables sociétés, flottes, memberships et les colonnes tenant des véhicules, chauffeurs et shifts.

Après application et validation des migrations multi-sociétés sur l'environnement cible :

```sh
deno run --allow-env --allow-net scripts/demo-tenants.ts --apply
```

Pour autoriser explicitement une exécution sur production, ajouter `DEMO_ALLOW_PRODUCTION=true` dans l'environnement sécurisé. Cette protection ne remplace pas la vérification préalable des migrations ni la validation du jeu de données.

Pour supprimer les comptes et données de démonstration :

```sh
deno run --allow-env --allow-net scripts/demo-tenants.ts --cleanup
```

Le script ne doit pas être exécuté avant que les migrations de la branche soient appliquées à l'environnement cible et que l'accès Auth Admin soit disponible. Il ne contient aucune clé ni aucun mot de passe.
