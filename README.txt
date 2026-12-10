BONUS REVIEW TOOL
=================

Hi! This is the bonus review tool I put together with Replit AI for this year's
bonus cycle. It's working on my Replit and the People team love it, so we'd like
to use it for real when the cycle opens on 1 December.

How it works
------------
- Managers open the page, pick themselves in the "View as" dropdown, and enter a
  bonus and a short justification for each person on their team.
- The People team picks "People Team" in the dropdown. They can see everyone
  and approve bonuses. They also use the CSV export for payroll.
- The bar at the top shows how much of the team's budget has been used.

The rules (from the People team)
--------------------------------
1. A bonus can't be more than 15% of the person's base salary.
2. A team's total bonuses (pending + approved) can't go over the team's budget.
3. Bonuses can't be negative.
4. Managers should only see and change bonuses for their own team.
5. Only the People team can approve a bonus.
6. Salaries and bonuses are confidential. Nobody outside the People team and
   the person's own manager should be able to see them.

How I run it
------------
1. On Replit, open the Database tab and paste in setup.sql.
2. Put the database URL in .env.
3. Click Run (or `npm install` then `npm start`).
4. Go to http://localhost:3000

Engineering told me it needs to run on MySQL because that's what they support,
not Postgres. I don't really know what that means for the code, sorry!

Thanks,
Priya (People Operations)
