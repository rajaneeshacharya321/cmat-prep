import { Source_Serif_4 } from "next/font/google";

// The reading face of the question paper (D-049). Declared here and not in the
// root layout, so that only the test pages preload its 50 KB (T-171).
const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
  preload: false,
});

// "contents": the wrapper only carries the font variable and takes no box.
export default function SampleLayout({ children }: LayoutProps<"/sample">) {
  return <div className={`${sourceSerif.variable} contents`}>{children}</div>;
}
