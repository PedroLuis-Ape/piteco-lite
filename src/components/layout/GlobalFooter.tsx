/**
 * APE – Apprentice Practice & Enhancement
 * © 2025 APE Education. Todos os direitos reservados.
 */

import { Link } from "react-router-dom";
import { isPersonalEdition } from "@/local/personalEdition";

export function GlobalFooter() {
  // Windows: the terms page belongs to the public site, which the personal edition does not offer.
  if (isPersonalEdition()) return null;
  return (
    <footer className="w-full py-3 px-4 mt-auto">
      <div className="max-w-6xl mx-auto">
        {/* Desktop: single line */}
        <div className="hidden sm:flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
          <span>© 2025 APE – Apprentice Practice & Enhancement</span>
          <span aria-hidden="true">•</span>
          <Link 
            to="/about" 
            className="text-foreground/80 hover:text-foreground transition-colors duration-200"
          >
            Termos
          </Link>
        </div>
        
        {/* Mobile: two lines */}
        <div className="flex sm:hidden flex-col items-center gap-0.5 text-[10px] text-muted-foreground">
          <Link 
            to="/about" 
            className="text-foreground/80 hover:text-foreground transition-colors duration-200"
          >
            Termos de Uso
          </Link>
        </div>
      </div>
    </footer>
  );
}
