import { LookupForm } from "./lookup-form";

export const metadata = { title: "Find an order" };

export default function OrdersPage() {
  return (
    <div className="cfa-order">
      <h1 className="cfa-h1">Find an order</h1>
      <p>Enter your order number and the email you used at checkout. Both are in your confirmation email.</p>
      <LookupForm />
    </div>
  );
}
