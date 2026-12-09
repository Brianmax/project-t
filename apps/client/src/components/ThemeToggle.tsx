import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

export default function ThemeToggle({ collapsed }: { collapsed?: boolean }) {
  const { theme, toggle } = useTheme();

  return (
    <button
      onClick={toggle}
      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-on-surface-medium hover:text-on-surface hover:bg-surface-raised dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.07] transition-all duration-150"
      title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
    >
      {theme === 'dark' ? (
        <Sun size={18} className="flex-shrink-0 text-amber-400" />
      ) : (
        <Moon size={18} className="flex-shrink-0" />
      )}
      {!collapsed && (
        <span className="truncate">
          {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        </span>
      )}
    </button>
  );
}
