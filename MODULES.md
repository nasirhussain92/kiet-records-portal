# Adding a new module

Every module is under per-user access automatically once these three steps are done.

1. Register it (SQL, once):
   ```sql
   insert into portal_modules(key, label, covers, default_access, sort)
   values ('achievements', 'Achievements', 'Awards and recognitions', 'role', 110);
   ```
   `default_access` decides what people get until an Administrator sets it for them on Users & Roles:
   - `role`: Viewers get View, Editors get Edit (normal modules)
   - `view`: everyone gets View only
   - `none`: closed to everyone until given (restricted modules, like NAVTTC)

2. Put each of its tables under module access (SQL, once per table):
   ```sql
   select apply_module_policies('achievements', 'achievements');
   ```
   Read needs View or Edit, add/change needs Edit, delete is Administrator only.

3. Map its route in `src/config.ts` → `ROUTE_MODULE`, e.g. `[/^\/achievements/, 'achievements']`,
   and wrap the route in `App.tsx` with `G('/achievements', <Page perms={P('/achievements')} />)`.

The module then shows on Users & Roles for every person, is hidden from the menu for anyone with No access,
and the database refuses its data to them. Administrators always see and edit everything.
Documents in the File Register stay visible portal-wide, whoever uploaded them.
