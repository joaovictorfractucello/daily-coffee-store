"use client";

import {
  CreditCard,
  EnvelopeSimple,
  IdentificationCard,
  MapPin,
  Phone,
  Plus,
  QrCode,
  Storefront,
  Truck,
  User,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  emptyStateScreenClass,
  StateIllustration,
} from "@/components/StateIllustration";
import {
  addressLabelIcons,
  addressTitle,
} from "@/components/account/address-label";
import { ReadOnlyField } from "@/components/account/ReadOnlyField";
import { FormMessage, rateLimitMinutes } from "@/components/auth/FormFeedback";
import { CardThumb } from "@/components/CardThumb";
import { CartSkeleton } from "@/components/cart/CartSkeleton";
import { checkoutCopy as copy } from "@/data/copy";
import { apiRequest } from "@/lib/api-client";
import { sumCartLines } from "@/lib/cart";
import { createUuid } from "@/lib/uuid";
import {
  isValidCpf,
  onlyDigits,
  phoneField,
  type FulfillmentTypeValue,
  type PaymentMethodValue,
} from "@/lib/checkout-schemas";
import { formatPrice } from "@/lib/format";
import {
  checkoutLink,
  menuLink,
  newAddressLink,
  paymentLink,
  signInLinkReturningTo,
} from "@/lib/links";
import type { PublicAddress } from "@/server/presenters/address.presenter";
import type { PublicOrder } from "@/server/presenters/order.presenter";
import { CheckoutSummary } from "./CheckoutSummary";
import { maskCpf, maskPhone } from "./masks";
import { OptionCard, SectionTitle } from "./OptionCard";
import { useCartStore } from "@/stores/cart-store";
import { useCheckoutCart } from "./use-checkout-cart";

type CheckoutViewProps = {
  addresses: PublicAddress[];
  // Da conta, só para a pessoa conferir: não vão no pedido (o servidor lê da sessão).
  name: string;
  email: string;
  phone: string | null;
  // Sem cliente no Asaas ainda: o primeiro pedido pede o CPF.
  needsCpf: boolean;
};

const inputClass =
  "auth-input h-12 w-full rounded-[8px] border border-line pr-4 pl-11 text-base text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-ink-soft/70 hover:border-ink-soft/60 focus-visible:border-accent focus-visible:shadow-[0_0_0_4px_rgb(42_29_22/0.15)] focus-visible:outline-none aria-invalid:border-danger";

const textLinkClass =
  "inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold underline-offset-4 hover:underline";

const ADDRESS_SECTION_ID = "checkout-address";
const PHONE_ID = "checkout-phone";
const CPF_ID = "checkout-cpf";

const addAddressLink = `${newAddressLink}?next=${encodeURIComponent(checkoutLink)}`;

type TextFieldProps = {
  id: string;
  label: string;
  icon: typeof Phone;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  placeholder: string;
  autoComplete?: string;
};

function TextField({
  id,
  label,
  icon: Icon,
  value,
  onChange,
  error,
  hint,
  placeholder,
  autoComplete,
}: TextFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <div className="relative mt-1.5">
        <Icon
          aria-hidden="true"
          size={20}
          className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-soft/70"
        />
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-note`}
          className={inputClass}
        />
      </div>
      <p
        id={`${id}-note`}
        className={`mt-1.5 text-sm ${error ? "text-danger" : "text-ink-soft"}`}
      >
        {error ?? hint}
      </p>
    </div>
  );
}

function IconBox({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center">{children}</span>
  );
}

function OptionText({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="min-w-0">
      <span className="block font-bold">{title}</span>
      <span className="block text-sm text-ink-soft">{hint}</span>
    </span>
  );
}

function openBlankTab(message: string) {
  const tab = window.open("", "_blank");
  if (!tab) return null;
  // A página do Asaas não ganha acesso à nossa aba.
  tab.opener = null;
  tab.document.body.textContent = message;
  return tab;
}

export function CheckoutView({
  addresses,
  name,
  email,
  phone,
  needsCpf,
}: CheckoutViewProps) {
  const router = useRouter();
  const { hydrated, isEmpty, cart, removedUnavailable, items, reload } =
    useCheckoutCart();
  const setPendingPayment = useCartStore((state) => state.setPendingPayment);
  const checkoutKey = useRef<string | null>(null);

  const defaultAddress =
    addresses.find((address) => address.isDefault) ?? addresses[0];
  const [fulfillment, setFulfillment] = useState<FulfillmentTypeValue>(
    addresses.length > 0 ? "DELIVERY" : "PICKUP",
  );
  const [addressId, setAddressId] = useState(defaultAddress?.id ?? "");
  const [phoneValue, setPhoneValue] = useState(phone ? maskPhone(phone) : "");
  const [cpfValue, setCpfValue] = useState("");
  const [cpfRequired, setCpfRequired] = useState(needsCpf);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodValue>("PIX");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    phone?: string;
    cpf?: string;
    address?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);

  // A tela fica guardada pelo Next (Cache Components) e pelo "voltar" do navegador: ao sair, o botão
  // volta a ficar livre e o próximo "Pagar" é um checkout novo.
  useEffect(() => {
    const reset = () => {
      checkoutKey.current = null;
      setSubmitting(false);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      reset();
    };
  }, []);

  if (!hydrated) return <CartSkeleton />;

  if (isEmpty) {
    return (
      <div
        className={`flex flex-col items-center py-12 text-center ${emptyStateScreenClass.short}`}
      >
        <StateIllustration name="cartEmpty" />
        <p className="mt-4 text-lg font-bold">{copy.emptyTitle}</p>
        <p className="mt-1 text-ink-soft">{copy.emptyText}</p>
        <Link href={menuLink} className="button button-accent mt-6">
          {copy.seeMenu}
        </Link>
      </div>
    );
  }

  if (cart.status === "error") {
    return (
      <div
        role="alert"
        className="flex flex-col items-center py-10 text-center"
      >
        <StateIllustration name="error" />
        <p className="mt-4 font-bold text-danger-ink">{copy.error}</p>
        <button
          type="button"
          onClick={reload}
          className="button button-outline-ink mt-5 cursor-pointer"
        >
          {copy.retry}
        </button>
      </div>
    );
  }

  if (cart.status === "loading" || cart.lines.length === 0) {
    return <CartSkeleton />;
  }

  const { lines } = cart;
  const selectedAddress = addresses.find((address) => address.id === addressId);
  const subtotalInCents = sumCartLines(
    lines.map(({ product, quantity }) => ({
      priceInCents: product.priceInCents,
      quantity,
    })),
  );
  const deliveryFeeInCents =
    fulfillment === "DELIVERY"
      ? (selectedAddress?.deliveryFeeInCents ?? null)
      : 0;
  const totalInCents = subtotalInCents + (deliveryFeeInCents ?? 0);
  const itemCount = lines.reduce((total, line) => total + line.quantity, 0);

  // Leva a pessoa até o que precisa ser corrigido. Espera o próximo desenho: o campo de CPF pode
  // ter acabado de aparecer.
  function showField(id: string) {
    requestAnimationFrame(() => {
      const element = document.getElementById(id);
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: "center" });
    });
  }

  // Só para avisar cedo: o servidor revalida tudo ao criar o pedido.
  function validate() {
    const errors: typeof fieldErrors = {};
    if (fulfillment === "DELIVERY" && !selectedAddress) {
      errors.address = copy.errors.chooseAddress;
    }
    if (!phoneField.safeParse(phoneValue).success) {
      errors.phone = copy.contact.phoneInvalid;
    }
    if (cpfRequired && !isValidCpf(cpfValue)) {
      errors.cpf = copy.contact.cpfInvalid;
    }
    setFieldErrors(errors);
    if (errors.address) showField(ADDRESS_SECTION_ID);
    else if (errors.phone) showField(PHONE_ID);
    else if (errors.cpf) showField(CPF_ID);
    return Object.keys(errors).length === 0;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!validate()) return;

    checkoutKey.current ??= createUuid();
    setSubmitting(true);
    // A aba da fatura precisa abrir já no clique: depois de esperar a API, o navegador a bloqueia.
    const invoiceTab =
      paymentMethod === "CREDIT_CARD"
        ? openBlankTab(copy.openingInvoice)
        : null;
    const result = await apiRequest<{ order: PublicOrder }>("POST", "/orders", {
      items,
      fulfillmentType: fulfillment,
      addressId: fulfillment === "DELIVERY" ? addressId : undefined,
      phone: onlyDigits(phoneValue),
      paymentMethod,
      checkoutKey: checkoutKey.current,
      cpf: cpfRequired ? onlyDigits(cpfValue) : undefined,
    });

    if (result.ok) {
      const { order } = result.data;
      // O carrinho continua cheio até o pagamento ser confirmado; só marcamos qual pedido é.
      setPendingPayment({ code: order.code, payBy: order.payBy });
      const invoiceUrl = order.payment?.invoiceUrl;
      if (invoiceUrl) invoiceTab?.location.replace(invoiceUrl);
      else invoiceTab?.close();
      // Esta aba acompanha o pagamento; se a nova foi bloqueada, o link da fatura está lá.
      router.push(paymentLink(order.code));
      return;
    }

    invoiceTab?.close();

    setSubmitting(false);
    if (result.status === 401) {
      return router.push(signInLinkReturningTo(checkoutLink));
    }
    // O carrinho mudou: uma chave nova evita reaproveitar um pedido antigo.
    if (result.code === "CART_ITEMS_UNAVAILABLE") {
      checkoutKey.current = null;
      return reload();
    }
    if (result.code === "CPF_REQUIRED") {
      setCpfRequired(true);
      setFieldErrors({ cpf: copy.contact.cpfInvalid });
      return showField(CPF_ID);
    }
    if (result.code === "CUSTOMER_REJECTED") {
      setFieldErrors({ cpf: copy.errors.customerRejected });
      return showField(CPF_ID);
    }
    const message =
      result.code === "DELIVERY_UNAVAILABLE"
        ? copy.errors.deliveryUnavailable
        : result.code === "ADDRESS_NOT_FOUND"
          ? copy.errors.addressNotFound
          : result.code === "PAYMENT_UNAVAILABLE"
            ? copy.errors.paymentUnavailable
            : result.code === "PAYMENT_IN_PROGRESS"
              ? copy.errors.paymentInProgress
              : result.status === 429
                ? copy.errors.rateLimited(
                    rateLimitMinutes(result.retryAfterSeconds),
                  )
                : copy.errors.generic;
    setFormError(message);
  }

  return (
    <div className="flex flex-col gap-8">
      <CheckoutSummary
        lines={lines}
        subtotalInCents={subtotalInCents}
        deliveryFeeInCents={deliveryFeeInCents}
        fulfillment={fulfillment}
        totalInCents={totalInCents}
        itemCount={itemCount}
      />

      <form onSubmit={submit} noValidate className="flex flex-col gap-8">
        {removedUnavailable && (
          <FormMessage tone="info">{copy.unavailable}</FormMessage>
        )}

        <section className="flex flex-col gap-3">
          <SectionTitle>{copy.receive.title}</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
            <OptionCard
              name="fulfillment"
              value="DELIVERY"
              checked={fulfillment === "DELIVERY"}
              onChange={() => setFulfillment("DELIVERY")}
            >
              <IconBox>
                <Truck aria-hidden="true" size={22} />
              </IconBox>
              <OptionText
                title={copy.receive.delivery}
                hint={copy.receive.deliveryHint}
              />
            </OptionCard>
            <OptionCard
              name="fulfillment"
              value="PICKUP"
              checked={fulfillment === "PICKUP"}
              onChange={() => setFulfillment("PICKUP")}
            >
              <IconBox>
                <Storefront aria-hidden="true" size={22} />
              </IconBox>
              <OptionText
                title={copy.receive.pickup}
                hint={copy.receive.pickupHint}
              />
            </OptionCard>
          </div>
        </section>

        {fulfillment === "DELIVERY" ? (
          <section
            id={ADDRESS_SECTION_ID}
            tabIndex={-1}
            className="flex flex-col gap-3 focus-visible:outline-none"
            aria-label={copy.address.title}
          >
            <h3 className="text-sm font-bold">{copy.address.title}</h3>
            {addresses.length === 0 ? (
              <div className="rounded-[1.5rem] bg-surface p-5 text-center">
                <p className="font-bold">{copy.address.emptyTitle}</p>
                <p className="mt-1 text-sm text-ink-soft">
                  {copy.address.emptyText}
                </p>
                <Link
                  href={addAddressLink}
                  className="button button-accent mt-4 w-full sm:w-auto"
                >
                  <Plus aria-hidden="true" size={18} />
                  {copy.address.add}
                </Link>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-3" role="radiogroup">
                  {addresses.map((address) => {
                    const Icon = addressLabelIcons[address.label];
                    const title = addressTitle(address);
                    const street = `${address.street}, ${address.number}`;
                    const titleIsStreet = title === street;
                    return (
                      <OptionCard
                        key={address.id}
                        name="address"
                        value={address.id}
                        checked={address.id === addressId}
                        onChange={() => {
                          setAddressId(address.id);
                          setFieldErrors((errors) => ({
                            ...errors,
                            address: undefined,
                          }));
                        }}
                      >
                        <CardThumb src="/images/enderecos/mapa.webp">
                          <MapPin
                            aria-hidden="true"
                            size={26}
                            weight="fill"
                            className="relative text-accent drop-shadow-[0_2px_2px_rgb(43_30_23/0.25)]"
                          />
                        </CardThumb>
                        <span className="min-w-0 flex-1 text-[0.9375rem]">
                          <span className="flex items-center gap-1.5 font-bold">
                            <Icon
                              aria-hidden="true"
                              size={17}
                              className="shrink-0"
                            />
                            <span className="truncate">{title}</span>
                          </span>
                          <span className="block truncate text-sm text-ink-soft">
                            {[titleIsStreet ? null : street, address.complement]
                              .filter(Boolean)
                              .join(" · ") || address.neighborhood}
                          </span>
                          <span className="block truncate text-sm text-ink-soft">
                            {address.neighborhood}, {address.city} -{" "}
                            {address.state}
                          </span>
                          <span className="mt-1 block text-sm font-semibold">
                            {copy.address.fee(
                              formatPrice(address.deliveryFeeInCents),
                            )}
                          </span>
                        </span>
                      </OptionCard>
                    );
                  })}
                </div>
                {fieldErrors.address && (
                  <p role="alert" className="text-sm text-danger">
                    {fieldErrors.address}
                  </p>
                )}
                <Link href={addAddressLink} className={textLinkClass}>
                  <Plus aria-hidden="true" size={16} />
                  {copy.address.addAnother}
                </Link>
              </>
            )}
          </section>
        ) : (
          <section
            aria-label={copy.pickup.title}
            className="flex items-start gap-3 rounded-[1rem] bg-surface p-4"
          >
            <MapPin aria-hidden="true" size={22} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-bold">{copy.pickup.title}</p>
              <p className="text-sm text-ink-soft">{copy.pickup.text}</p>
            </div>
          </section>
        )}

        <section className="flex flex-col gap-4">
          <SectionTitle>{copy.contact.title}</SectionTitle>
          <dl className="flex flex-col gap-4">
            <ReadOnlyField label={copy.contact.nameLabel} icon={User}>
              {name}
            </ReadOnlyField>
            <ReadOnlyField
              label={copy.contact.emailLabel}
              icon={EnvelopeSimple}
            >
              {email}
            </ReadOnlyField>
          </dl>
          <TextField
            id={PHONE_ID}
            label={copy.contact.phoneLabel}
            icon={Phone}
            value={phoneValue}
            onChange={(value) => {
              setPhoneValue(maskPhone(value));
              setFieldErrors((errors) => ({ ...errors, phone: undefined }));
            }}
            error={fieldErrors.phone}
            hint={copy.contact.phoneHint}
            placeholder={copy.contact.phonePlaceholder}
            autoComplete="tel-national"
          />
          {cpfRequired && (
            <TextField
              id={CPF_ID}
              label={copy.contact.cpfLabel}
              icon={IdentificationCard}
              value={cpfValue}
              onChange={(value) => {
                setCpfValue(maskCpf(value));
                setFieldErrors((errors) => ({ ...errors, cpf: undefined }));
              }}
              error={fieldErrors.cpf}
              hint={copy.contact.cpfHint}
              placeholder={copy.contact.cpfPlaceholder}
            />
          )}
        </section>

        <section className="flex flex-col gap-3">
          <SectionTitle>{copy.payment.title}</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
            <OptionCard
              name="payment"
              value="PIX"
              checked={paymentMethod === "PIX"}
              onChange={() => setPaymentMethod("PIX")}
            >
              <IconBox>
                <QrCode aria-hidden="true" size={22} />
              </IconBox>
              <OptionText
                title={copy.payment.pix}
                hint={copy.payment.pixHint}
              />
            </OptionCard>
            <OptionCard
              name="payment"
              value="CREDIT_CARD"
              checked={paymentMethod === "CREDIT_CARD"}
              onChange={() => setPaymentMethod("CREDIT_CARD")}
            >
              <IconBox>
                <CreditCard aria-hidden="true" size={22} />
              </IconBox>
              <OptionText
                title={copy.payment.card}
                hint={copy.payment.cardHint}
              />
            </OptionCard>
          </div>
        </section>

        {formError && <FormMessage>{formError}</FormMessage>}
        <div className="flex flex-col gap-2">
          {/* No celular só o botão fica preso acima da barra de baixo: a barra baixa cobre menos. */}
          <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] max-lg:z-30 max-lg:border-t max-lg:border-line max-lg:bg-background max-lg:px-(--gutter) max-lg:py-2">
            <button
              type="submit"
              disabled={
                submitting ||
                (fulfillment === "DELIVERY" && addresses.length === 0)
              }
              className="button button-accent w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? copy.summary.paying
                : copy.summary.pay(formatPrice(totalInCents))}
            </button>
          </div>
          <p className="text-center text-xs text-ink-soft">
            {copy.summary.secure}
          </p>
        </div>
      </form>
    </div>
  );
}
