/**
 * Menu SIMULE (decision d'equipe, semaine 1) en attendant les modules 2 (stock) et
 * 3 (recettes/menu). A remplacer par l'appel au catalogue reel quand il existera.
 * Port fidele de backend/src/orders/demo-menu.ts (backend equipe).
 */
export interface DemoDish {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
  available: boolean;
  extras: { id: string; label: string; price: number }[];
  removals: string[];
}

export const DEMO_MENU: readonly DemoDish[] = [
  {
    id: 'plat-couscous',
    name: 'Couscous du chef',
    category: 'Plats',
    description: 'Légumes de saison, semoule et sauce maison.',
    price: 18.5,
    available: true,
    extras: [
      { id: 'extra-merguez', label: 'Merguez supplémentaire', price: 4.5 },
      { id: 'extra-oeuf', label: 'Œuf', price: 2 },
    ],
    removals: ['Piment', 'Coriandre'],
  },
  {
    id: 'plat-poulet',
    name: 'Poulet grillé',
    category: 'Plats',
    description: 'Poulet mariné, pommes de terre et salade.',
    price: 16,
    available: true,
    extras: [{ id: 'extra-frites', label: 'Frites supplémentaires', price: 3 }],
    removals: ['Oignon', 'Salade'],
  },
  {
    id: 'plat-pates',
    name: 'Pâtes crème et champignons',
    category: 'Plats',
    description: 'Crème, champignons et parmesan.',
    price: 14,
    available: true,
    extras: [{ id: 'extra-parmesan', label: 'Parmesan', price: 2.5 }],
    removals: ['Champignons'],
  },
  {
    id: 'dessert-tiramisu',
    name: 'Tiramisu maison',
    category: 'Desserts',
    description: 'Préparé chaque matin.',
    price: 7.5,
    available: true,
    extras: [],
    removals: [],
  },
  {
    id: 'boisson-citronnade',
    name: 'Citronnade fraîche',
    category: 'Boissons',
    description: 'Citron pressé, servie fraîche.',
    price: 4,
    available: true,
    extras: [],
    removals: [],
  },
];
