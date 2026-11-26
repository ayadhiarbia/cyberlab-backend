# KRYPTON — Frontend

Interface React/Vite pour le backend Django REST Framework de KRYPTON.

L'agent d'analyse des alertes de la plateforme s'appelle KRAKEN.

## Démarrage

1. Démarrer le backend à la racine du dépôt : `python manage.py runserver`.
2. Dans `frontend/`, installer les dépendances : `npm install`.
3. Lancer l'interface : `npm run dev`.
4. Ouvrir `http://localhost:4200`.

L'API cible par défaut `http://127.0.0.1:8000/api`. Pour utiliser une autre adresse,
copier `.env.example` vers `.env.local` puis modifier `VITE_API_URL`.
Le backend doit autoriser l'origine du frontend dans `CORS_ALLOWED_ORIGINS`.

Les étudiants accèdent aux labs publiés et aux challenges. Les outils de gestion,
de revue et d'administration sont affichés selon le rôle retourné par `/accounts/me/`;
les permissions restent appliquées et vérifiées côté backend.

Les jetons de connexion restent dans l'onglet courant et sont supprimés à la déconnexion.
Un nouvel onglet ou une nouvelle session de navigateur demande une nouvelle connexion.

Les laboratoires peuvent être associés à une image Docker (port HTTP 80). Le backend
les lance avec Docker et publie le port sur l'interface locale de la machine hôte.
