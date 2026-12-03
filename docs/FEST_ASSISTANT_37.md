# FEST’ASSISTANT — Preview du ticket 37

La Preview de la branche `feat/fest-assistant-37` active l’onglet Assistant via `VITE_FEST_ASSISTANT_PREVIEW=true`. La Preview sans configuration Supabase utilise les données de démonstration de FEST’APP. Elle n’applique aucune migration.

## Moteur local

Chrome doit exposer son API intégrée `LanguageModel`. La disponibilité dépend du navigateur, de l’appareil, du modèle téléchargé et du type d’entrée. L’application utilise la réponse progressive réelle du moteur. Elle traite les PDF texte et les photos localement quand l’entrée correspondante est disponible. Les PDF scannés nécessitent une image de page. L’historique est conservé sur l’appareil. Le partage se fait par le menu système ou le presse-papiers.

La recherche locale consulte les manifestations, recettes, archives et fiches matériel déjà visibles dans l’application. Les références ouvrent leur rubrique d’origine. La recherche Wikipédia transmet explicitement les termes publics de la question à l’API Wikipédia. Les autres contenus restent sur l’appareil.

## Essai du moteur hébergé

OpenRouter propose des variantes `:free` avec un quota de 20 requêtes par minute et 50 par jour pour un compte gratuit. Le tableau d’activité OpenRouter suit la consommation. Les deux limites externes et le prix unitaire maximum de zéro s’appliquent aux requêtes de l’application. La configuration doit utiliser un espace OpenRouter gratuit dédié, sans recharge ni crédit acheté. La route refuse les variantes payantes, désactive les replis et demande des hébergeurs qui refusent la collecte des données. En cas de refus, elle bloque la requête.

Pour activer l’essai sur cette branche seulement, configurer `FEST_ASSISTANT_OPENROUTER_FREE=true`, `FEST_ASSISTANT_OPENROUTER_KEY` comme secret serveur, `FEST_ASSISTANT_MODEL` comme identifiant explicite finissant par `:free`,. La variable publique `VITE_FEST_ASSISTANT_AUTH_KEY` permet au compte FEST’APP habituel de se connecter à la Preview. Le serveur vérifie uniquement la session et l’appartenance au comité. La session de l’assistant est distincte de celle de l’application et ne synchronise aucune fiche. L’essai utilise uniquement des questions fictives. Les pièces et les résultats des recherches internes restent réservés au moteur local.

[OpenRouter — modèles gratuits](https://openrouter.ai/collections/free-models) · [OpenRouter — confidentialité](https://openrouter.ai/docs/guides/privacy/data-collection) · [Chrome — Prompt API](https://developer.chrome.com/docs/ai/prompt-api)

Google Gemini et OpenAI restent désactivés dans cette Preview. Le quota, les conditions territoriales et la politique de traitement doivent être confirmés sur le compte réellement utilisé avant de permettre des données du comité. Gmail, Google Drive, le rapprochement comptable et la tâche quotidienne nécessitent encore une intégration. Avant cette étape, prévoir OAuth en lecture seule et vérifier les sauvegardes et la restauration dans un environnement isolé.
