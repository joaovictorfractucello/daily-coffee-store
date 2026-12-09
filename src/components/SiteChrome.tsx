import { Suspense } from "react";
import { BottomNav, BottomNavFallback } from "@/components/BottomNav";
import { Footer } from "@/components/Footer";
import { FooterVisibility } from "@/components/FooterVisibility";

// Rodapé e barra de baixo da loja. Ficam nos layouts da home e da loja (e não no layout raiz)
// porque as telas de login e cadastro não os mostram: são um momento de foco no formulário.
export function SiteChrome() {
  return (
    <>
      <Suspense fallback={<Footer />}>
        <FooterVisibility>
          <Footer />
        </FooterVisibility>
      </Suspense>
      <Suspense fallback={<BottomNavFallback />}>
        <BottomNav />
      </Suspense>
    </>
  );
}
