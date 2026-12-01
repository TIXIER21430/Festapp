# Comptabilité FEST’APP

La comptabilité est accessible dans **Plus → Comptabilité du comité**, ou depuis
**Bilan financier** dans une manifestation. Le bilan global est filtré par année
civile selon la date comptable. Les ventes et les annulations sont datées à Paris.
Les fonds de caisse, transferts, relevés bancaires et recettes rapprochées restent
hors résultat. Une dépense provisoire est visible et rejoint le résultat après
validation de son montant et de sa date réels.

Pour rattacher une recette déjà enregistrée par la caisse, choisir **Recette
déjà comptée en caisse** puis la vente correspondante. Le journal conserve le
rapprochement et le justificatif éventuel. Le rapprochement V1 concerne une vente
à la fois. Les dépôts de banque sont classés par date et exercice. En cas de
dépôt interrompu, l'écriture reste enregistrée et permet de redéposer le fichier.
L'export du bilan produit un CSV importable dans Excel. La boîte d'impression
du navigateur permet de produire un PDF.

## Recette et mise en service

1. Sur un projet Supabase de recette disposant du schéma `festapp_spaces`,
   `festapp_members` et `festapp_snapshots`, appliquer
   `supabase/migrations/20261201160824_accounting_33.sql`. Utiliser des
   comptes de recette administrateur, éditeur et lecteur.
2. Exécuter `npm ci`, `npm test` et `npm run build`. Les tests SQL lancent
   la migration dans PostgreSQL embarqué et exercent les politiques avec
   plusieurs utilisateurs. Vérifier également le dépôt et téléchargement d'un
   PDF sur le Storage hébergé avec les comptes de recette.
3. En production, appliquer la migration avant de publier le frontend, puis
   construire avec `VITE_FESTAPP_PRODUCTION_MODE=true` et la clé publiable
   `VITE_SUPABASE_PUBLISHABLE_KEY` du projet FEST’APP. Les comptes existants
   utilisent leur e-mail et mot de passe dans **Plus → Sauvegarde et synchronisation**.
   Les administrateurs et éditeurs écrivent. Les membres lecteurs consultent.
   Les PDF sont privés à l'espace du comité.
4. Si des écritures se trouvent dans la sauvegarde partagée existante ou sur
   un appareil, les vérifier dans **Reprendre les anciennes écritures** et les
   importer avec une date et un dossier. Reprendre les ventes avant leurs
   annulations. La référence d'origine empêche une seconde importation.
   Les anciens enregistrements et originaux locaux restent disponibles.
5. Contrôler le bilan sur deux sessions. Le journal se rafraîchit après chaque
   enregistrement, au retour sur l'onglet et toutes les dix secondes. Les nouvelles
   lignes et PDF sont conservés dans Supabase et doivent être couverts par la
   sauvegarde de la base et des objets Storage. Le ZIP historique de
   l'application concerne les fichiers et fiches locaux.

Un retour au frontend précédent laisse les écritures et PDF dans Supabase.
