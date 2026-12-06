import type { AnchorHTMLAttributes } from "react";
import { PLANTASA_WHATSAPP_URL } from "../lib/site-contact";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "target" | "rel">;

export default function WhatsAppLink(props: Props) {
  return <a {...props} href={PLANTASA_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" />;
}
