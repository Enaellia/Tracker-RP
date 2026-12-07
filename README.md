# Tracker-RP

hello ! ✨ 

sur une suggestion de @march-mars et une idée originale de FizzyElf je vous propose aujourd'hui un petit tracker automatique de rps, pensé pour les forums rpg utilisant le blank theme de kim. 
l'idée était de permettre aux membres de retrouver directement dans leur profil l'ensemble de leurs rps, sans avoir à tenir manuellement un carnet de bord. ♥

le tracker récupère les sujets auxquels le personnage a participé et les classe selon leur statut :

- en rouge, les rps auxquels le personnage n'a pas répondu en dernier ;
- en vert, ceux pour lesquels il attend une réponse ;
- en gris, ceux dont le statut n'a pas pu être déterminé.

on y retrouve également le titre du sujet, sa date d'ouverture, le pseudo du dernier personnage ayant répondu ainsi que la date et l'heure de sa réponse. les rps rouges apparaissent automatiquement en haut de la liste. 

**installation**
le code est prévu pour le profil simple du blank theme. aucune modification des templates d'origine n'est normalement nécessaire.

il vous faudra simplement installer le javascript sur toutes les pages, ajouter le css à votre feuille de style et renseigner les identifiants de vos forums de rp dans les paramètres du javascript.
pour trouver l'identifiant d'un forum, il suffit de regarder son url : par exemple, pour /f23-bliblablou, l'identifiant est 23.
les couleurs, la hauteur du tracker et les bordures sont directement personnalisables au début du css. vous pouvez évidemment adapter le code aux besoins et à l'esthétique de votre forum.

**quelques précisions**
le tracker se base sur les participants aux rp (qu'on voit en haut d'un post). il ne nécessite donc aucune intervention de la part des membres. les données peuvent avoir quelques minutes de décalage en raison du cache. dans le cas des rps à plus de deux participants, le rouge indique simplement que le personnage n'est pas le dernier à avoir répondu, indépendamment de l'ordre de passage. les rps ne s'ajoutnt que lorsque vous avez répondu une première fois avec votre personnage même si vous ne l'avez pas ouvert !
si vous n'utilisez pas les participants d'un rp dans votre code, je vous conseille de laisser la balise existante dans le template, et de la passer en display:none dans le css; ainsi elle existera toujours, le tracker se basera dessus mais elle ne s'affichera pas.

**hors blank theme**
si vous n'utilisez pas le blank theme, voici les balises qui sont liées au tracker, celles à modifier selon votre structure:
profile_view_body > #wombat .user_profile

topics_list_box > .topicslist_row

topics_list_box > .topictitle

topics_list_box > .topic-author

topics_list_box > .topicslist-lastpost

topics_list_box > .topicslist-stats

topics_list_box > .pagination

viewtopic_body > {POSTERS_LIST}

viewtopic_body > .post_row .post_date

**compatibilité** : forumactif, blank theme de kim, profil simple.
**code** : par moi, relu et parfois corrigé par IA lorsque je ne comprenais pas où ça merdait.

crédit apprécié
