import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, LayoutGrid, ShoppingBag, User } from 'lucide-react';
import { cn } from '@/lib/utils';

const navItems = [
    { label: 'Home', icon: Home, path: '/' },
    { label: 'Category', icon: LayoutGrid, path: '/categories' },
    { label: 'Orders', icon: ShoppingBag, path: '/orders' },
    { label: 'Profile', icon: User, path: '/profile' },
];

const BottomNav = () => {
    const location = useLocation();

    return (
        // Outer wrapper owns the safe-area padding so it adds to the height
        // instead of squeezing the 64px content row (which pushed icons up).
        <nav className="fixed bottom-0 left-0 right-0 z-[500] bg-white border-t border-gray-100 md:hidden shadow-[0_-8px_30px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-stretch justify-around h-[72px] px-2">
                {navItems.map((item) => {
                    const isActive = location.pathname === item.path ||
                        (item.path !== '/' && location.pathname.startsWith(item.path));

                    return (
                        <Link
                            key={item.path}
                            to={item.path}
                            className="flex-1 flex items-center justify-center relative"
                        >
                            {/* Top accent line, sits flush inside the nav's top edge */}
                            <span
                                className={cn(
                                    "absolute top-0 left-1/2 -translate-x-1/2 h-[3px] rounded-b-full bg-primary transition-all duration-300",
                                    isActive ? "w-10 opacity-100" : "w-0 opacity-0"
                                )}
                            />

                            {/* Pill wraps icon + label so both stay centered together */}
                            <div
                                className={cn(
                                    "flex flex-col items-center justify-center gap-1.5 px-5 py-2 rounded-2xl transition-colors duration-300",
                                    isActive
                                        ? "bg-gradient-to-b from-primary/15 to-primary/5"
                                        : "bg-transparent"
                                )}
                            >
                                <item.icon
                                    size={24}
                                    strokeWidth={isActive ? 2.5 : 2}
                                    className={cn(
                                        "shrink-0 transition-colors duration-300",
                                        isActive ? "text-primary" : "text-gray-400"
                                    )}
                                />
                                <span
                                    className={cn(
                                        "text-[11px] leading-none font-bold tracking-tight transition-colors duration-300",
                                        isActive ? "text-primary" : "text-gray-400"
                                    )}
                                >
                                    {item.label}
                                </span>
                            </div>
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
};

export default BottomNav;
