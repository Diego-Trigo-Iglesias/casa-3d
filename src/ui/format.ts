const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
export const formatMoney = (amount: number) => euros.format(amount);
