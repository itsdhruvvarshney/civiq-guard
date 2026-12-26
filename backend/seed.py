"""Initialise the local schema and optionally generate an independent scenario."""

import argparse

from sqlalchemy import text

from .database import DATA_DIR, SessionLocal
from .simulation import generate, initialise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--seed", type=int, help="Create and activate a new run for this seed"
    )
    args = parser.parse_args()
    if args.seed is not None and not 0 <= args.seed < 2**31:
        parser.error("--seed must be between 0 and 2147483647")
    initialise()
    if args.seed is not None:
        with SessionLocal.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            run = generate(db, args.seed)
            print(f"Created run {run.id} for seed {run.seed}.")
    print(f"Initialised CIVIQ GUARD at {DATA_DIR}")


if __name__ == "__main__":
    main()
