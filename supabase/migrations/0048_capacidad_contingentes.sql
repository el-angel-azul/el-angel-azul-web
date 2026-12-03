alter table contingentes add column capacidad integer
 check (capacidad between 1 and 100000);
