-- 026: Pending investment orders (schema ready for buy & sell), exact ledger linkage, and idempotent operations.
-- investment_transactions remains strictly for settled trades.

CREATE TABLE investment_pending_orders (
  id uuid PRIMARY KEY,
  portfolio_id uuid NOT NULL,
  instrument_id uuid NOT NULL,
  currency_code text NOT NULL,
  cash_asset_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('buy', 'sell')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'settled', 'cancelled')),
  gross_minor bigint CHECK (gross_minor IS NULL OR gross_minor > 0),
  quantity numeric(48,18) CHECK (quantity IS NULL OR (quantity > 0 AND quantity <> 'NaN'::numeric)),
  fee_minor bigint NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  ordered_at timestamptz NOT NULL,
  settled_at timestamptz,
  cancelled_at timestamptz,
  settled_transaction_id uuid UNIQUE REFERENCES investment_transactions(id) ON DELETE RESTRICT,
  note text CHECK (note IS NULL OR length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, currency_code),
  FOREIGN KEY (portfolio_id, currency_code) REFERENCES investment_portfolios(id, currency_code) ON DELETE RESTRICT,
  FOREIGN KEY (instrument_id, currency_code) REFERENCES investment_instruments(id, currency_code) ON DELETE RESTRICT,
  FOREIGN KEY (cash_asset_id, currency_code) REFERENCES assets(id, currency_code) ON DELETE RESTRICT,
  CONSTRAINT pending_order_kind_amount CHECK (
    (kind = 'buy' AND gross_minor IS NOT NULL AND quantity IS NULL)
    OR (kind = 'sell' AND quantity IS NOT NULL AND gross_minor IS NULL)
  ),
  CONSTRAINT pending_order_status_shape CHECK (
    (status = 'pending' AND settled_at IS NULL AND cancelled_at IS NULL AND settled_transaction_id IS NULL)
    OR (status = 'settled' AND settled_at IS NOT NULL AND cancelled_at IS NULL AND settled_transaction_id IS NOT NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND settled_at IS NULL AND settled_transaction_id IS NULL)
  )
);

CREATE INDEX investment_pending_orders_status_idx ON investment_pending_orders(status, kind, currency_code);
CREATE INDEX investment_pending_orders_pair_idx ON investment_pending_orders(portfolio_id, instrument_id, ordered_at DESC);

CREATE FUNCTION protect_investment_pending_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Investment pending order history is append-only';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Investment pending order history is append-only';
  END IF;
  IF NEW.status = 'settled' THEN
    IF (to_jsonb(NEW) - 'status' - 'settled_at' - 'settled_transaction_id')
       IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'settled_at' - 'settled_transaction_id')
       OR NEW.settled_at IS NULL OR NEW.settled_transaction_id IS NULL OR NEW.cancelled_at IS NOT NULL THEN
      RAISE EXCEPTION 'Investment pending order history is append-only';
    END IF;
  ELSIF NEW.status = 'cancelled' THEN
    IF (to_jsonb(NEW) - 'status' - 'cancelled_at')
       IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'cancelled_at')
       OR NEW.cancelled_at IS NULL OR NEW.settled_at IS NOT NULL OR NEW.settled_transaction_id IS NOT NULL THEN
      RAISE EXCEPTION 'Investment pending order history is append-only';
    END IF;
  ELSE
    RAISE EXCEPTION 'Investment pending order history is append-only';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER investment_pending_order_protected
  BEFORE UPDATE OR DELETE ON investment_pending_orders
  FOR EACH ROW EXECUTE FUNCTION protect_investment_pending_order();

-- Extend single-entry append-only ledger to hold pending buy cash movements and their reversals.
ALTER TABLE ledger_movements ADD COLUMN investment_pending_order_id uuid;
ALTER TABLE ledger_movements ADD FOREIGN KEY (investment_pending_order_id, currency_code)
  REFERENCES investment_pending_orders(id, currency_code) ON DELETE RESTRICT;

ALTER TABLE ledger_movements DROP CONSTRAINT ledger_movements_component_check;
ALTER TABLE ledger_movements ADD CONSTRAINT ledger_movements_component_check
  CHECK (component IN ('principal', 'charge', 'investment_principal', 'investment_fee', 'investment_pending', 'reversal'));

ALTER TABLE ledger_movements DROP CONSTRAINT ledger_exactly_one_source;
ALTER TABLE ledger_movements ADD CONSTRAINT ledger_exactly_one_source
  CHECK (num_nonnulls(activity_id, investment_transaction_id, investment_pending_order_id) = 1);

ALTER TABLE ledger_movements DROP CONSTRAINT ledger_source_component;
ALTER TABLE ledger_movements ADD CONSTRAINT ledger_source_component CHECK (
  (activity_id IS NOT NULL AND component IN ('principal', 'charge', 'reversal') AND investment_fee_id IS NULL)
  OR (investment_transaction_id IS NOT NULL AND component IN ('investment_principal', 'investment_fee', 'reversal') AND charge_id IS NULL)
  OR (investment_pending_order_id IS NOT NULL AND component IN ('investment_pending', 'reversal') AND charge_id IS NULL AND investment_fee_id IS NULL)
);

CREATE UNIQUE INDEX one_investment_pending_movement
  ON ledger_movements(investment_pending_order_id) WHERE component = 'investment_pending';
CREATE INDEX investment_pending_cash_source_idx
  ON ledger_movements(investment_pending_order_id) WHERE investment_pending_order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION enforce_ledger_reversal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original ledger_movements%ROWTYPE;
BEGIN
  IF NEW.component = 'reversal' THEN
    SELECT * INTO original FROM ledger_movements WHERE id = NEW.reverses_movement_id;
    IF original.id IS NULL OR original.component = 'reversal'
       OR NEW.activity_id IS DISTINCT FROM original.activity_id
       OR NEW.investment_transaction_id IS DISTINCT FROM original.investment_transaction_id
       OR NEW.investment_pending_order_id IS DISTINCT FROM original.investment_pending_order_id
       OR NEW.asset_id <> original.asset_id OR NEW.currency_code <> original.currency_code
       OR NEW.amount_minor::numeric <> -original.amount_minor::numeric
       OR NEW.charge_id IS NOT NULL OR NEW.investment_fee_id IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid ledger reversal';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Extend investment_operations for idempotent pending order mutations.
ALTER TABLE investment_operations
  ADD COLUMN pending_order_id uuid REFERENCES investment_pending_orders(id) ON DELETE RESTRICT;

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'investment_operations'::regclass
      AND contype = 'c'
      AND (pg_get_constraintdef(oid) LIKE '%operation%' OR pg_get_constraintdef(oid) LIKE '%num_nonnulls%')
  LOOP
    EXECUTE format('ALTER TABLE investment_operations DROP CONSTRAINT %I', c.conname);
  END LOOP;
END;
$$;

ALTER TABLE investment_operations ADD CONSTRAINT investment_operations_operation_check
  CHECK (operation IN ('opening', 'trade', 'replace', 'void', 'price', 'pending_create', 'pending_settle', 'pending_cancel'));
ALTER TABLE investment_operations ADD CONSTRAINT investment_operations_one_target
  CHECK (num_nonnulls(opening_id, transaction_id, price_id, pending_order_id) = 1);
ALTER TABLE investment_operations ADD CONSTRAINT investment_operations_target_by_op CHECK (
  (operation = 'opening' AND opening_id IS NOT NULL)
  OR (operation = 'price' AND price_id IS NOT NULL)
  OR (operation IN ('trade', 'replace', 'void', 'pending_settle') AND transaction_id IS NOT NULL)
  OR (operation IN ('pending_create', 'pending_cancel') AND pending_order_id IS NOT NULL)
);
