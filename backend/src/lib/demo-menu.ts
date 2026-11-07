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
  /** Photo affichee au client ; les recettes publiees utilisent leur propre imageUrl. */
  imageUrl: string;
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
    imageUrl: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=85',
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
    imageUrl: 'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?auto=format&fit=crop&w=1200&q=85',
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
    imageUrl: 'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?auto=format&fit=crop&w=1200&q=85',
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
    imageUrl: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=1200&q=85',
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
    imageUrl: 'https://images.unsplash.com/photo-1497534446932-c925b458314e?auto=format&fit=crop&w=1200&q=85',
    extras: [],
    removals: [],
  },
];
