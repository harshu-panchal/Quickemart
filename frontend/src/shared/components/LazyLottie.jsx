import React, { Suspense, lazy } from "react";

// lottie-react pulls in lottie-web (~300 KB). Animations are decorative, so
// load the player on demand instead of shipping it in the first screen's JS.
const Lottie = lazy(() => import("lottie-react"));

const LazyLottie = (props) => (
  <Suspense fallback={null}>
    <Lottie {...props} />
  </Suspense>
);

export default LazyLottie;
