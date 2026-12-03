# Guide de l'espace apprenants AWS re/Start (Chad Cloud Talent)

Adresse : sayctchad.org/aws-restart/espace

## Les rôles

- **Apprenant** : voit le planning avec les liens, les cours, les ressources, pose des questions, remplit les questionnaires.
- **Assistant** : comme le formateur, sans la gestion des comptes.
- **Formateur** : gère aussi les comptes apprenants et les questionnaires.
- **Administrateur** : tout, plus l'export CSV des identifiants initiaux.

Connexion : email + mot de passe. À la première connexion, chacun doit choisir son mot de passe personnel.

## Ajouter une séance au planning

1. Connectez-vous, ouvrez l'onglet **Admin**, puis **Planning**.
2. Bouton **Ajouter une séance** : semaine, date, horaires, thème, mode (en ligne ou en salle), lieu, lien de visioconférence, statut.
3. Pour un changement de dernière minute, modifiez la séance (crayon) et passez son statut à **Modifié** : le badge apparaît pour les apprenants. Utilisez **Jour férié** ou **Pas de séance** pour les jours sans cours.

## Publier une annonce

Onglet **Admin**, puis **Annonces** : titre, contenu, et la case **Épingler** pour la mettre en haut de l'accueil des apprenants.

## Ajouter un fichier ou un lien dans les ressources

1. Page **Ressources**, bouton **Ajouter une ressource** (visible de l'équipe seulement).
2. Donnez un titre, choisissez le module, la semaine et la catégorie.
3. Fichier de 2,5 Mo maximum, ou un lien pour les gros fichiers (enregistrements sur Drive ou YouTube non répertorié).
4. **Règle importante** : ne jamais publier les contenus officiels AWS (supports Canvas, laboratoires, questions d'examen). Ils sont protégés par le droit d'auteur. Mettez uniquement des liens vers eux, et nos propres contenus.

## Rédiger les notes de cours

Page **Cours** : chaque bloc a un crayon (équipe seulement) pour remplir les objectifs, le résumé, les notes en français, les liens officiels et l'avancement.

## Répondre à une question

1. Page **Questions** : le compteur **en attente** s'affiche pour l'équipe. Si la variable SMTP_PASS est configurée dans Vercel, un email part aussi à sayctchad@gmail.com à chaque nouvelle question.
2. Bouton **Répondre** sous la question. Les boutons à côté permettent de marquer **Résolue**, d'**épingler dans la FAQ** ou de **masquer** un message déplacé.
3. Les questions posées avec « Publier sans afficher mon nom » montrent le vrai nom à l'équipe seulement.

## Saisir les présences

1. Onglet **Admin**, puis **Présences** : choisissez la séance.
2. Pour chaque apprenant, touchez **P** (présent), **R** (retard), **AJ** (absent justifié) ou **A** (absent). Touchez à nouveau pour effacer.
3. Le tableau en dessous montre le taux de chacun et le taux global. Une alerte apparaît dès 3 absences non justifiées.
4. **Export CSV** (admin et formateur) : une colonne par séance, les totaux et le taux par apprenant.

## Questionnaires de début et de fin

1. Onglet **Admin**, puis **Questionnaires** : ouvrez le questionnaire de **début** au lancement, celui de **fin** pendant la dernière semaine, puis **fermez**.
2. Les apprenants voient une bannière sur leur accueil tant qu'ils n'ont pas répondu. Une seule réponse par personne et par phase.
3. Les indicateurs pour le rapport à l'Ambassade se calculent automatiquement :
   - **Confiance** : pourcentage d'apprenants avec une moyenne d'au moins 4 sur 5 aux affirmations 2, 4 et 5 (cible : 75 %).
   - **Connaissance** : pareil pour les affirmations 6, 7 et 8 (cible : 80 %).
   - L'écart entre le début et la fin s'affiche dès que les deux phases ont des réponses.
4. **Export CSV (rapport Ambassade)** : toutes les réponses détaillées, avec les réponses ouvertes.

## Gérer les comptes

1. Onglet **Admin**, puis **Apprenants** (formateur et administrateur).
2. Création en lot : une ligne par personne, au format `email;Nom complet` (ajoutez `;assistant` pour un assistant).
3. Chaque compte reçoit un mot de passe initial généré. **Transmission individuelle uniquement, jamais dans le groupe WhatsApp.** L'administrateur peut télécharger l'export CSV des identifiants initiaux.
4. **Mot de passe oublié** : bouton clé sur la ligne de l'apprenant, un nouveau mot de passe initial est généré, à transmettre en privé.
5. Le bouton rouge désactive un compte sans le supprimer.

## En cas de problème

- Un apprenant ne peut pas se connecter : vérifiez son email dans la liste, réinitialisez son mot de passe.
- Le site semble ancien ou incomplet : rechargez la page (le téléphone garde parfois une vieille version en cache).
- Les emails de notification ne partent pas : vérifiez que SMTP_USER et SMTP_PASS sont renseignés dans Vercel. Sans eux, le compteur de questions en attente reste le repli.
