-- One database per service. Services never read each other's tables, only call each other's APIs.
CREATE DATABASE authdb;
CREATE DATABASE ridedb;
CREATE DATABASE paydb;
