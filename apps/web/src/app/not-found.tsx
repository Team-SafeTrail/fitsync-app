import Link from "next/link";
import { BrandMark } from "@/components/brand/Brand";
import { ArrowLeft } from "lucide-react";
import "./landing.css";

export default function NotFound() {
  return (
    <main id="main-content" className="fs-landing fs-not-found">
      <BrandMark width={54} height={44} />
      <h1>Không tìm thấy trang</h1>
      <Link href="/" className="btn-primary">
        <ArrowLeft size={17} aria-hidden="true" /> Trở về trang chủ
      </Link>
    </main>
  );
}
